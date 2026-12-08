// The signing pipeline for any call that a smart account must authorize
// (a transfer from it, or a change to its own signers):
//
//   1. simulate          build the transaction and simulate it; the host returns the
//                        authorization entry the account must sign
//   2. payload           set the expiry ledger; the host signature payload is
//                        sha256(XDR(HashIdPreimage::SorobanAuthorization))
//   3. digest            the account digest sha256(XDR(AuthDigestPreimage)), optionally
//                        cross-checked against the account's own `auth_digest`
//   4. sign              each signer signs the digest (ML-DSA-65, Ed25519, ...)
//   5. authPayload       AuthPayload { context_rule_ids, signers: { Signer: sig_data } }
//                        becomes the entry's signature
//   6. resimulate        simulate again with the signed entry; the account's
//                        __check_auth and each verifier run here, so a bad
//                        signature fails at this point
//   7. envelope          the fee payer signs the transaction envelope (Ed25519)
//   8. submit            send to the network and wait for the ledger
import { Keypair, Operation, Transaction, authorizeEntry, rpc, xdr } from '@stellar/stellar-sdk';
import { DEFAULT_RULE_ID, authDigest, authPayload, readAuthDigest } from './account.ts';
import { NETWORK_PASSPHRASE } from './network.ts';
import type { AccountSigner, SignerScheme } from './signers.ts';
import { type Landed, buildTx, simulate } from './tx.ts';

/** How long a signed authorization stays valid: about five minutes of ledgers. */
export const AUTH_VALID_LEDGERS = 60;

export type StageName =
  | 'simulate'
  | 'payload'
  | 'digest'
  | 'sign'
  | 'authPayload'
  | 'resimulate'
  | 'envelope'
  | 'submit';

export type StageResult =
  | { stage: 'simulate'; tx: Transaction; entry: xdr.SorobanAuthorizationEntry; latestLedger: number }
  | { stage: 'payload'; preimage: xdr.HashIdPreimage; payload: Uint8Array; validUntilLedger: number }
  | { stage: 'digest'; digest: Uint8Array; onChainDigest: Uint8Array | null }
  | { stage: 'sign'; scheme: SignerScheme; signer: xdr.ScVal; signature: Uint8Array; sigData: Uint8Array }
  | { stage: 'authPayload'; value: xdr.ScVal; entry: xdr.SorobanAuthorizationEntry }
  | { stage: 'resimulate'; tx: Transaction; simulation: rpc.Api.SimulateTransactionSuccessResponse }
  | { stage: 'envelope'; signature: Uint8Array; hint: Uint8Array; publicKey: string }
  | { stage: 'submit'; hash: string; landed: Landed };

/** Receives each stage as it starts and as it finishes, in execution order. */
export interface PipelineObserver {
  start?(stage: StageName): void;
  done?(result: StageResult): void;
}

export interface PreparedCall {
  tx: Transaction;
  entry: xdr.SorobanAuthorizationEntry;
  latestLedger: number;
}

/** Stage 1: build and simulate; returns the one entry the account must sign. */
export async function prepareSmartAccountCall(
  server: rpc.Server,
  feePayer: string,
  op: xdr.Operation,
): Promise<PreparedCall> {
  const tx = await buildTx(server, feePayer, op);
  const sim = await simulate(server, tx);
  const entries = sim.result?.auth ?? [];
  if (entries.length !== 1) throw new Error(`expected 1 auth entry, got ${entries.length}`);
  return { tx, entry: entries[0], latestLedger: sim.latestLedger };
}

export interface SignedAuth {
  entry: xdr.SorobanAuthorizationEntry;
  validUntilLedger: number;
  signaturePayload: Uint8Array;
  digest: Uint8Array;
  onChainDigest: Uint8Array | null;
  signatures: { scheme: SignerScheme; signer: xdr.ScVal; signature: Uint8Array; sigData: Uint8Array }[];
  authPayload: xdr.ScVal;
}

/**
 * Stages 2-5. Every signer signs the same account digest. When `crossCheck`
 * is set, the locally computed digest is compared with the account's own
 * `auth_digest` before anything is signed.
 */
export async function signSmartAccountAuth(opts: {
  server: rpc.Server;
  feePayer: string;
  account: string;
  entry: xdr.SorobanAuthorizationEntry;
  signers: AccountSigner[];
  validUntilLedger: number;
  ruleIds?: number[];
  crossCheck?: boolean;
  observer?: PipelineObserver;
}): Promise<SignedAuth> {
  const ruleIds = opts.ruleIds ?? [DEFAULT_RULE_ID]; // one auth context, matched by the default rule
  const obs = opts.observer ?? {};
  if (opts.signers.length === 0) throw new Error('no signers');
  const trace = {} as Omit<SignedAuth, 'entry' | 'validUntilLedger'>;
  obs.start?.('payload');
  const entry = await authorizeEntry(
    opts.entry,
    async (preimage, payload) => {
      obs.done?.({ stage: 'payload', preimage, payload, validUntilLedger: opts.validUntilLedger });

      obs.start?.('digest');
      const digest = authDigest(opts.account, payload, ruleIds);
      let onChainDigest: Uint8Array | null = null;
      if (opts.crossCheck) {
        onChainDigest = await readAuthDigest(opts.server, opts.feePayer, opts.account, payload, ruleIds);
        if (!bytesEqual(onChainDigest, digest)) throw new Error('auth digest mismatch with the account contract');
      }
      obs.done?.({ stage: 'digest', digest, onChainDigest });

      const signatures = opts.signers.map((s) => {
        obs.start?.('sign');
        const signature = s.signDigest(digest);
        const out = { scheme: s.scheme, signer: s.signer, signature, sigData: s.encodeSigData(signature) };
        obs.done?.({ stage: 'sign', ...out });
        return out;
      });

      obs.start?.('authPayload');
      const value = authPayload(signatures, ruleIds);
      Object.assign(trace, { signaturePayload: payload, digest, onChainDigest, signatures, authPayload: value });
      return { signatureScVal: value };
    },
    opts.validUntilLedger,
    NETWORK_PASSPHRASE,
  );
  obs.done?.({ stage: 'authPayload', value: trace.authPayload, entry });
  return { ...trace, entry, validUntilLedger: opts.validUntilLedger };
}

/**
 * Stage 6: rebuild the transaction with the signed entry and simulate it. The
 * account's __check_auth runs here, so a bad signature fails at this point
 * with a SimulationError carrying the host's error events.
 */
export async function assembleSignedCall(
  server: rpc.Server,
  prepared: PreparedCall,
  signed: xdr.SorobanAuthorizationEntry,
) {
  const op = prepared.tx.operations[0];
  if (op.type !== 'invokeHostFunction') throw new Error('expected invokeHostFunction');
  const withAuth = await buildTx(
    server,
    prepared.tx.source,
    Operation.invokeHostFunction({ func: op.func, auth: [signed] }),
  );
  const simulation = await simulate(server, withAuth);
  return { tx: rpc.assembleTransaction(withAuth, simulation).build(), simulation };
}

/** Stages 7-8: the fee payer signs the envelope, then the transaction is sent and awaited. */
export async function signAndSubmit(
  server: rpc.Server,
  tx: Transaction,
  feePayer: Keypair,
  observer: PipelineObserver = {},
): Promise<Landed> {
  observer.start?.('envelope');
  tx.sign(feePayer);
  const decorated = tx.signatures[tx.signatures.length - 1];
  observer.done?.({
    stage: 'envelope',
    signature: decorated.signature.toBytes(),
    hint: decorated.hint.toBytes(),
    publicKey: feePayer.publicKey(),
  });

  observer.start?.('submit');
  const sent = await server.sendTransaction(tx);
  if (sent.status !== 'PENDING') {
    throw new Error(`sendTransaction ${sent.status}: ${sent.errorResult?.toXDR('base64') ?? ''}`);
  }
  const res = await server.pollTransaction(sent.hash, { attempts: 30, sleepStrategy: () => 1000 });
  if (res.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`transaction ${sent.hash} ${res.status}`);
  }
  const landed = res as Landed;
  observer.done?.({ stage: 'submit', hash: sent.hash, landed });
  return landed;
}

export interface SmartAccountCallResult {
  signed: SignedAuth;
  simulation: rpc.Api.SimulateTransactionSuccessResponse;
  landed: Landed;
}

/** Runs all eight stages for one operation that `account` must authorize. */
export async function runSmartAccountCall(opts: {
  server: rpc.Server;
  feePayer: Keypair;
  account: string;
  op: xdr.Operation;
  signers: AccountSigner[];
  crossCheck?: boolean;
  observer?: PipelineObserver;
}): Promise<SmartAccountCallResult> {
  const obs = opts.observer ?? {};
  const feePayer = opts.feePayer.publicKey();

  obs.start?.('simulate');
  const prepared = await prepareSmartAccountCall(opts.server, feePayer, opts.op);
  obs.done?.({ stage: 'simulate', ...prepared });

  const signed = await signSmartAccountAuth({
    server: opts.server,
    feePayer,
    account: opts.account,
    entry: prepared.entry,
    signers: opts.signers,
    validUntilLedger: prepared.latestLedger + AUTH_VALID_LEDGERS,
    crossCheck: opts.crossCheck,
    observer: obs,
  });

  obs.start?.('resimulate');
  const { tx, simulation } = await assembleSignedCall(opts.server, prepared, signed.entry);
  obs.done?.({ stage: 'resimulate', tx, simulation });

  const landed = await signAndSubmit(opts.server, tx, opts.feePayer, obs);
  return { signed, simulation, landed };
}

/**
 * Stages 1-6 only: signs and simulates without submitting. Used to show that
 * the network rejects an authorization (a forged signature, or a missing
 * signer). Throws the SimulationError from stage 6.
 */
export async function simulateSmartAccountCall(opts: {
  server: rpc.Server;
  feePayer: string;
  account: string;
  op: xdr.Operation;
  signers: AccountSigner[];
  observer?: PipelineObserver;
}) {
  const obs = opts.observer ?? {};
  obs.start?.('simulate');
  const prepared = await prepareSmartAccountCall(opts.server, opts.feePayer, opts.op);
  obs.done?.({ stage: 'simulate', ...prepared });
  const signed = await signSmartAccountAuth({
    ...opts,
    entry: prepared.entry,
    validUntilLedger: prepared.latestLedger + AUTH_VALID_LEDGERS,
  });
  obs.start?.('resimulate');
  const { tx, simulation } = await assembleSignedCall(opts.server, prepared, signed.entry);
  obs.done?.({ stage: 'resimulate', tx, simulation });
  return { signed, tx, simulation };
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}
