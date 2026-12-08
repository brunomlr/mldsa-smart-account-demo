// Generic transaction plumbing: build, simulate, submit, measure.
import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  Operation,
  Transaction,
  TransactionBuilder,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { NETWORK_PASSPHRASE } from './network.ts';

export type Landed = rpc.Api.GetSuccessfulTransactionResponse;

export async function buildTx(
  server: rpc.Server,
  sourcePublicKey: string,
  op: xdr.Operation,
): Promise<Transaction> {
  const source = await loadAccount(server, sourcePublicKey);
  return new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: NETWORK_PASSPHRASE })
    .addOperation(op)
    .setTimeout(120)
    .build();
}

/**
 * The source account's current sequence number. Unlike rpc.Server.getAccount,
 * which reports any failure as "Account not found", this lets network errors
 * through unchanged and says "not found" only when the ledger has no entry.
 */
export async function loadAccount(server: rpc.Server, publicKey: string): Promise<Account> {
  const key = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(publicKey).xdrPublicKey() }));
  const res = await server.getLedgerEntries(key);
  const data = res.entries[0]?.val;
  if (!data) throw new Error(`Account not found on testnet: ${publicKey}`);
  if (data.type !== 'account') throw new Error(`unexpected ledger entry type ${data.type}`);
  return new Account(publicKey, data.account.seqNum.toString());
}

/** Simulation that throws on failure, with the host's error message. */
export async function simulate(
  server: rpc.Server,
  tx: Transaction,
): Promise<rpc.Api.SimulateTransactionSuccessResponse> {
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new SimulationError(sim.error, errorEvents(sim.events ?? []));
  if (rpc.Api.isSimulationRestore(sim)) throw new Error('simulation requires a ledger entry restore');
  return sim;
}

export class SimulationError extends Error {
  readonly hostError: string;
  /** The `error` diagnostic events the host emitted, innermost first. */
  readonly errorEvents: string[];
  constructor(hostError: string, errorEvents: string[]) {
    super(`simulation failed: ${hostError}`);
    this.hostError = hostError;
    this.errorEvents = errorEvents;
  }
}

function errorEvents(events: xdr.DiagnosticEvent[]): string[] {
  const out: string[] = [];
  for (const d of events) {
    const body = d.event.body;
    if (body.type !== 'v0' || body.v0.topics[0]?.type !== 'scvSymbol') continue;
    if (scValToNative(body.v0.topics[0]) !== 'error') continue;
    const contract = d.event.contractId ? `${Address.contract(d.event.contractId.toBytes()).toString()} ` : '';
    out.push(`${contract}${body.v0.topics.slice(1).map(toJson).join(' ')} ${toJson(body.v0.data)}`);
  }
  return out;
}

export const toJson = (v: xdr.ScVal) =>
  JSON.stringify(scValToNative(v), (_k, x) =>
    x instanceof Uint8Array ? `<${x.length} bytes>` : typeof x === 'bigint' ? x.toString() : x);

/** Calls a contract function without submitting, and returns its result. */
export async function readContract(
  server: rpc.Server,
  sourcePublicKey: string,
  contractId: string,
  method: string,
  ...args: xdr.ScVal[]
): Promise<xdr.ScVal> {
  const tx = await buildTx(server, sourcePublicKey, new Contract(contractId).call(method, ...args));
  const sim = await simulate(server, tx);
  if (!sim.result) throw new Error(`${method} returned no result`);
  return sim.result.retval;
}

export async function sendAndWait(server: rpc.Server, tx: Transaction): Promise<Landed> {
  const sent = await server.sendTransaction(tx);
  if (sent.status !== 'PENDING') {
    throw new Error(`sendTransaction ${sent.status}: ${sent.errorResult?.toXDR('base64') ?? ''}`);
  }
  const res = await server.pollTransaction(sent.hash, {
    attempts: 30,
    sleepStrategy: () => 1000,
  });
  if (res.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`transaction ${sent.hash} ${res.status}`);
  }
  return res as Landed;
}

/** Simulates, assembles, signs with the source key and submits one operation. */
export async function submitOp(server: rpc.Server, source: Keypair, op: xdr.Operation): Promise<Landed> {
  const tx = await buildTx(server, source.publicKey(), op);
  const prepared = await server.prepareTransaction(tx);
  prepared.sign(source);
  return sendAndWait(server, prepared);
}

/** Uploads a Wasm program. Returns its hash, which is also its ledger key. */
export async function uploadWasm(server: rpc.Server, source: Keypair, wasm: Uint8Array) {
  const landed = await submitOp(server, source, Operation.uploadContractWasm({ wasm }));
  return { wasmHash: sha256(wasm), landed };
}

/** Deploys an instance of an uploaded program, running its constructor. */
export async function deployContract(
  server: rpc.Server,
  source: Keypair,
  wasmHash: Uint8Array,
  constructorArgs: xdr.ScVal[] = [],
) {
  const op = Operation.createCustomContract({
    address: new Address(source.publicKey()),
    wasmHash,
    constructorArgs,
    salt: crypto.getRandomValues(new Uint8Array(32)),
  });
  const landed = await submitOp(server, source, op);
  if (!landed.returnValue) throw new Error('deploy returned no address');
  return { contractId: Address.fromScVal(landed.returnValue).toString(), landed };
}

/**
 * How the fee of a landed Soroban transaction splits (stroops), from the
 * transaction meta (Protocol 23+ meta v4).
 *   inclusion      = feeCharged - nonRefundable - refundable (the bid for inclusion)
 *   nonRefundable  CPU, ledger reads and writes, transaction size
 *   refundable     rent + events and return value; rent is part of it
 */
export interface FeeSplit {
  total: bigint;
  inclusion: bigint;
  nonRefundable: bigint;
  refundable: bigint;
  rent: bigint;
}

export interface TxMetrics {
  hash: string;
  ledger: number;
  /** Ledger close time, seconds since the epoch. */
  createdAt: number;
  feeCharged: bigint;
  fee: FeeSplit | null;
  envelopeBytes: number;
}

export function feeSplit(landed: Landed): FeeSplit | null {
  const meta = landed.resultMetaXdr;
  const ext = meta.type === 'v4' ? meta.v4.sorobanMeta?.ext : undefined;
  if (ext?.type !== 'v1') return null;
  const total = landed.resultXdr.feeCharged;
  const nonRefundable = ext.v1.totalNonRefundableResourceFeeCharged;
  const refundable = ext.v1.totalRefundableResourceFeeCharged;
  return { total, inclusion: total - nonRefundable - refundable, nonRefundable, refundable, rent: ext.v1.rentFeeCharged };
}

export function landedMetrics(landed: Landed): TxMetrics {
  return {
    hash: landed.txHash,
    ledger: landed.ledger,
    createdAt: landed.createdAt,
    feeCharged: landed.resultXdr.feeCharged,
    fee: feeSplit(landed),
    envelopeBytes: landed.envelopeXdr.toXDR().length,
  };
}

/** One ledger entry whose lifetime (TTL) or size a transaction changed. Rent pays for these. */
export interface RentChange {
  /** Readable description of the ledger key. */
  key: string;
  durability: 'persistent' | 'temporary' | 'code';
  /** Ledger until which the entry lived before; null if the transaction created it. */
  liveUntilBefore: number | null;
  liveUntilAfter: number;
  /** XDR size of the entry before and after, when the entry itself was written. */
  sizeBefore: number | null;
  sizeAfter: number | null;
}

/**
 * Entries whose TTL was extended or that were created or resized, read from
 * the operation's ledger changes in the meta. A TTL entry is matched to its
 * data entry by sha256 of the data entry's ledger key.
 */
export function rentChanges(landed: Landed): RentChange[] {
  const meta = landed.resultMetaXdr;
  if (meta.type !== 'v4') return [];
  const tx = landed.envelopeXdr;
  const sorobanData = tx.type === 'envelopeTypeTx' && tx.v1.tx.ext.type === 'sorobanData' ? tx.v1.tx.ext.sorobanData : null;
  const keys = sorobanData
    ? [...sorobanData.resources.footprint.readOnly, ...sorobanData.resources.footprint.readWrite]
    : [];
  const byHash = new Map(keys.map((k) => [bytesToHex(sha256(k.toXDR())), k]));

  const ttlBefore = new Map<string, number>();
  const ttlAfter = new Map<string, number>();
  const sizeBefore = new Map<string, number>();
  const sizeAfter = new Map<string, number>();
  for (const op of meta.v4.operations) {
    for (const change of op.changes) {
      const entry =
        change.type === 'ledgerEntryState' ? change.state
        : change.type === 'ledgerEntryUpdated' ? change.updated
        : change.type === 'ledgerEntryCreated' ? change.created
        : change.type === 'ledgerEntryRestored' ? change.restored
        : null;
      if (!entry) continue;
      const before = change.type === 'ledgerEntryState';
      if (entry.data.type === 'ttl') {
        const h = bytesToHex(entry.data.ttl.keyHash.toBytes());
        (before ? ttlBefore : ttlAfter).set(h, entry.data.ttl.liveUntilLedgerSeq);
      } else {
        const k = ledgerKeyOf(entry);
        if (!k) continue;
        (before ? sizeBefore : sizeAfter).set(bytesToHex(sha256(k.toXDR())), entry.toXDR().length);
      }
    }
  }
  const out: RentChange[] = [];
  for (const [h, after] of ttlAfter) {
    const k = byHash.get(h);
    const d = k ? describeLedgerKey(k) : { label: `ledger key hash ${h.slice(0, 16)}…`, durability: 'persistent' as const };
    out.push({
      key: d.label,
      durability: d.durability,
      liveUntilBefore: ttlBefore.get(h) ?? null,
      liveUntilAfter: after,
      sizeBefore: sizeBefore.get(h) ?? null,
      sizeAfter: sizeAfter.get(h) ?? null,
    });
  }
  return out;
}

function ledgerKeyOf(entry: xdr.LedgerEntry): xdr.LedgerKey | null {
  const d = entry.data;
  if (d.type === 'contractData') {
    return xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: d.contractData.contract,
        key: d.contractData.key,
        durability: d.contractData.durability,
      }),
    );
  }
  if (d.type === 'contractCode') {
    return xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: d.contractCode.hash }));
  }
  return null;
}

/** A short readable form of a Soroban ledger key. */
export function describeLedgerKey(k: xdr.LedgerKey): { label: string; durability: RentChange['durability'] } {
  if (k.type === 'contractData') {
    const cd = k.contractData;
    const contract = Address.fromScAddress(cd.contract).toString();
    const key = cd.key.type === 'scvLedgerKeyContractInstance' ? 'instance' : toJson(cd.key);
    const durability = cd.durability.name === 'temporary' ? 'temporary' : 'persistent';
    return { label: `${contract} ${key}`, durability };
  }
  if (k.type === 'contractCode') return { label: `wasm ${bytesToHex(k.contractCode.hash.toBytes())}`, durability: 'code' };
  return { label: k.type, durability: 'persistent' };
}

export interface CpuFigure {
  instructions: number;
  source: string;
}

/**
 * CPU instructions measured by the host for a landed transaction. Testnet RPC
 * returns the host's `core_metrics` diagnostic events, whose `cpu_insn` is the
 * measured count. Null when the RPC did not return them.
 */
export function measuredCpu(landed: Landed): CpuFigure | null {
  for (const d of landed.diagnosticEventsXdr ?? []) {
    const body = d.event.body;
    if (body.type !== 'v0') continue;
    const topics = body.v0.topics.map((t) => scValToNative(t));
    if (topics[0] === 'core_metrics' && topics[1] === 'cpu_insn') {
      return {
        instructions: Number(scValToNative(body.v0.data)),
        source: 'landed tx (core_metrics cpu_insn)',
      };
    }
  }
  return null;
}

/**
 * CPU instructions of a landed transaction: the measured count when the RPC
 * returns it, otherwise the instruction budget simulation declared for the
 * transaction, labelled as such.
 */
export function transactionCpu(
  landed: Landed,
  sim: rpc.Api.SimulateTransactionSuccessResponse,
): CpuFigure {
  return (
    measuredCpu(landed) ?? {
      instructions: sim.transactionData.build().resources.instructions,
      source: 'simulation (declared budget)',
    }
  );
}
