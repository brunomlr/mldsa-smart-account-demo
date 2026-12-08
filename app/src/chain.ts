// The app's bridge to packages/core: every on-chain action goes through the
// library; this file only records what the library returns.
import {
  type AccountSigner, type ContextRule, type DemoKeys, type Landed, type PipelineObserver, type StageResult,
  Contract, RPC_URL, SimulationError, deriveKeys, ed25519AccountSigner, feeSplit, landedMetrics, measuredCpu,
  mldsaAccountSigner, rentChanges, testnetServer, xdr,
} from './core.ts';
import deployments from '../../deployments/testnet.json';
import type { Field, RuleRecord, RunError, RunRecord, StageRecord, TxRecord } from './state.ts';
import { hex, hexPreview, num } from './lib/format.ts';

export const server = testnetServer();

export const DEPLOYMENT = {
  accountWasm: deployments.wasmHashes.account,
  mldsaVerifierWasm: deployments.wasmHashes.mldsaVerifier,
  ed25519VerifierWasm: deployments.wasmHashes.ed25519Verifier,
  mldsaVerifier: deployments.contracts.mldsaVerifier,
  ed25519Verifier: deployments.contracts.ed25519Verifier,
  openzeppelin: deployments.openzeppelin,
  updatedAt: deployments.updatedAt,
};

export function accountWasmHash(): Uint8Array {
  return Uint8Array.from(DEPLOYMENT.accountWasm.match(/../g)!.map((h) => parseInt(h, 16)));
}

let keyCache: { phrase: string; keys: DemoKeys } | null = null;
/** Keys derived from the stored phrase (cached; derivation runs PBKDF2 and ML-DSA keygen). */
export function keysFor(phrase: string): DemoKeys {
  if (keyCache?.phrase !== phrase) keyCache = { phrase, keys: deriveKeys(phrase) };
  return keyCache.keys;
}

export function mldsaSignerFor(phrase: string): AccountSigner {
  return mldsaAccountSigner(DEPLOYMENT.mldsaVerifier, keysFor(phrase).mldsa);
}
export function ed25519SignerFor(phrase: string): AccountSigner {
  return ed25519AccountSigner(DEPLOYMENT.ed25519Verifier, keysFor(phrase).ed25519Signer);
}

const nowIso = () => new Date().toISOString();

/** Records a landed transaction: metrics, fee split, CPU and rent, plus its envelope for decoding. */
export function txRecord(landed: Landed, simulationCpu?: number): TxRecord {
  const m = landedMetrics(landed);
  const fee = feeSplit(landed);
  const measured = measuredCpu(landed);
  return {
    hash: m.hash,
    ledger: m.ledger,
    closedAt: new Date(m.createdAt * 1000).toISOString(),
    capturedAt: nowIso(),
    feeCharged: m.feeCharged.toString(),
    fee: fee && {
      total: fee.total.toString(),
      inclusion: fee.inclusion.toString(),
      nonRefundable: fee.nonRefundable.toString(),
      refundable: fee.refundable.toString(),
      rent: fee.rent.toString(),
    },
    envelopeBytes: m.envelopeBytes,
    envelopeXdr: landed.envelopeXdr.toXDR('base64'),
    cpu: measured ?? (simulationCpu !== undefined ? { instructions: simulationCpu, source: 'simulation (declared budget)' } : null),
    rent: rentChanges(landed),
  };
}

export function ruleRecord(rule: ContextRule): RuleRecord {
  return {
    capturedAt: nowIso(),
    id: rule.id,
    name: rule.name,
    contextType: rule.contextType,
    policies: rule.policies,
    signers: rule.signers.map((s) => ({
      kind: s.kind,
      verifier: s.verifier,
      keyDataHex: s.keyData ? hex(s.keyData) : undefined,
      address: s.address,
    })),
    raw: rule.raw.toJson(),
  };
}

export function verifierName(address?: string): string {
  if (address === DEPLOYMENT.mldsaVerifier) return 'ML-DSA-65 verifier';
  if (address === DEPLOYMENT.ed25519Verifier) return 'Ed25519 verifier';
  return 'unknown verifier';
}

/** OpenZeppelin smart account errors (stellar-contracts v0.9.0-rc.1, smart_account/mod.rs). */
const ACCOUNT_ERRORS: Record<number, string> = {
  3000: 'ContextRuleNotFound', 3002: 'UnvalidatedContext', 3003: 'ExternalVerificationFailed',
  3004: 'NoSignersAndPolicies', 3005: 'PastValidUntil', 3006: 'SignerNotFound', 3007: 'DuplicateSigner',
  3013: 'KeyDataTooLarge', 3014: 'ContextRuleIdsLengthMismatch', 3016: 'UnauthorizedSigner',
};

export function contractErrorName(events: string[]): string | null {
  for (const e of events) {
    const m = /"code":(\d{4})/.exec(e);
    if (m && ACCOUNT_ERRORS[Number(m[1])]) return `${ACCOUNT_ERRORS[Number(m[1])]} (${m[1]})`;
  }
  return null;
}

/** A readable error. Network failures name the host; host errors keep the host's text. */
export function describeError(e: unknown): RunError {
  if (e instanceof SimulationError) {
    return { message: 'The network rejected the simulation.', hostError: e.hostError, events: e.errorEvents };
  }
  const msg = e instanceof Error ? e.message : String(e);
  if (/network error|failed to fetch|load failed|networkerror|err_|econn|timeout/i.test(msg)) {
    return { message: `Could not reach the testnet RPC or Friendbot (${new URL(RPC_URL).host}, friendbot.stellar.org). Check the connection and retry.`, hostError: msg };
  }
  return { message: msg };
}

// ---- pipeline recording ---------------------------------------------------

const TITLES: Record<StageResult['stage'], string> = {
  simulate: 'Authorization entry',
  payload: 'Host signature payload',
  digest: 'Account digest',
  sign: 'Signature',
  authPayload: 'AuthPayload',
  resimulate: 'Second simulation',
  envelope: 'Envelope signature',
  submit: 'Submission',
};

export const STAGE_ORDER: StageResult['stage'][] = [
  'simulate', 'payload', 'digest', 'sign', 'authPayload', 'resimulate', 'envelope', 'submit',
];

function invocationText(entry: xdr.SorobanAuthorizationEntry): string {
  const fn = entry.rootInvocation.function;
  if (fn.type !== 'sorobanAuthorizedFunctionTypeContractFn') return fn.type;
  const c = fn.contractFn;
  const args = c.args.map((a) => JSON.stringify(a.toJson())).join(', ');
  return `${c.functionName.toString()}(${args})`;
}

function stageFields(r: StageResult): { title: string; fields: Field[]; json?: StageRecord['json']; jsonLabel?: string } {
  switch (r.stage) {
    case 'simulate': {
      const c = r.entry.credentials;
      const creds = c.type === 'sorobanCredentialsAddress' ? c.address : c.type === 'sorobanCredentialsAddressV2' ? c.addressV2 : null;
      const nonce = creds ? creds.nonce.toString() : `none (${c.type})`;
      return {
        title: TITLES.simulate,
        fields: [
          { label: 'Invocation to authorize', value: invocationText(r.entry), mono: true },
          { label: 'Nonce', value: nonce, mono: true },
          { label: 'Simulated at ledger', value: num(r.latestLedger), mono: true },
          { label: 'Entry size', value: `${num(r.entry.toXDR().length)} bytes (unsigned)` },
        ],
        json: r.entry.toJson(),
        jsonLabel: 'SorobanAuthorizationEntry',
      };
    }
    case 'payload':
      return {
        title: TITLES.payload,
        fields: [
          { label: 'sha256(XDR(HashIdPreimage))', value: hex(r.payload), mono: true },
          { label: 'Valid until ledger', value: num(r.validUntilLedger), mono: true },
        ],
        json: r.preimage.toJson(),
        jsonLabel: 'HashIdPreimage',
      };
    case 'digest':
      return {
        title: TITLES.digest,
        fields: [
          { label: 'sha256(XDR(AuthDigestPreimage))', value: hex(r.digest), mono: true },
          ...(r.onChainDigest
            ? [{ label: 'auth_digest from the account (read call)', value: hex(r.onChainDigest), mono: true },
               { label: 'Cross-check', value: 'Equal: the app and the contract hash the same bytes', status: 'ok' as const }]
            : []),
        ],
      };
    case 'sign':
      return {
        title: r.scheme === 'ml-dsa-65' ? 'ML-DSA-65 signature' : 'Ed25519 signature',
        fields: [
          { label: 'Signature length', value: `${num(r.signature.length)} bytes` },
          { label: 'First 16 bytes', value: hexPreview(r.signature), mono: true },
          { label: 'sig_data length', value: `${num(r.sigData.length)} bytes${r.scheme === 'ml-dsa-65' ? ' (XDR of public key + signature)' : ''}` },
        ],
      };
    case 'authPayload':
      return {
        title: TITLES.authPayload,
        fields: [
          { label: 'Signers in the map', value: String(r.value.type === 'scvMap' ? (r.value.map?.find((e) => e.key.type === 'scvSymbol' && e.key.sym.toString() === 'signers')?.val as xdr.ScVal & { map?: unknown[] })?.map?.length ?? 0 : 0) },
          { label: 'Encoded size', value: `${num(r.value.toXDR().length)} bytes` },
          { label: 'Signed entry size', value: `${num(r.entry.toXDR().length)} bytes` },
        ],
        json: r.value.toJson(),
        jsonLabel: 'AuthPayload (ScVal)',
      };
    case 'resimulate': {
      const data = r.simulation.transactionData.build();
      return {
        title: TITLES.resimulate,
        fields: [
          { label: '__check_auth', value: 'Ran in simulation; every verifier returned true', status: 'ok' },
          { label: 'CPU instruction budget', value: num(data.resources.instructions), mono: true },
          { label: 'Resource fee', value: `${num(data.resourceFee)} stroops`, mono: true },
          { label: 'Footprint', value: `${data.resources.footprint.readOnly.length} read-only, ${data.resources.footprint.readWrite.length} read-write entries` },
        ],
      };
    }
    case 'envelope':
      return {
        title: TITLES.envelope,
        fields: [
          { label: 'Signed by (fee payer)', value: r.publicKey, mono: true },
          { label: 'Ed25519 signature', value: `${r.signature.length} bytes  ${hexPreview(r.signature)}`, mono: true },
        ],
      };
    case 'submit':
      return {
        title: TITLES.submit,
        fields: [
          { label: 'Transaction hash', value: r.hash, mono: true },
          { label: 'Ledger', value: num(r.landed.ledger), mono: true },
          { label: 'Status', value: 'SUCCESS', status: 'ok' },
        ],
      };
  }
}

/**
 * An observer that writes every stage into a RunRecord as it starts and ends,
 * and hands each new version of the record to `onChange`.
 */
export function recordingObserver(run: RunRecord, onChange: (run: RunRecord) => void): PipelineObserver & { fail(e: unknown): RunRecord; current(): RunRecord } {
  let current = run;
  let startedAt = 0;
  const set = (r: RunRecord) => {
    current = r;
    onChange(r);
  };
  return {
    start(stage) {
      startedAt = performance.now();
      set({ ...current, stages: [...current.stages, { stage, status: 'running', title: TITLES[stage], fields: [], startedAt: nowIso() }] });
    },
    done(result) {
      const stages = [...current.stages];
      const i = stages.findLastIndex((s) => s.stage === result.stage && s.status === 'running');
      const f = stageFields(result);
      const rec: StageRecord = {
        stage: result.stage,
        status: 'done',
        startedAt: i >= 0 ? stages[i].startedAt : nowIso(),
        ms: Math.round(performance.now() - startedAt),
        ...f,
      };
      if (i >= 0) stages[i] = rec;
      else stages.push(rec);
      set({ ...current, stages });
    },
    fail(e) {
      const err = describeError(e);
      const stages = current.stages.map((s) => (s.status === 'running' ? { ...s, status: 'error' as const } : s));
      const r = { ...current, stages, error: err };
      set(r);
      return r;
    },
    current: () => current,
  };
}

// ---- health -----------------------------------------------------------------

export type Health =
  | { status: 'checking' }
  | { status: 'ok'; ledger: number; checkedAt: string }
  | { status: 'missing'; missing: string[]; checkedAt: string }
  | { status: 'error'; error: RunError };

function contractInstanceKey(id: string): xdr.LedgerKey {
  return new Contract(id).getFootprint();
}

/** Checks that the programs and verifiers in deployments/testnet.json still exist on testnet. */
export async function checkDeployment(): Promise<Health> {
  try {
    const keys: [string, xdr.LedgerKey][] = [
      ['account program (wasm)', xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: accountWasmHash() }))],
      [`ML-DSA verifier ${DEPLOYMENT.mldsaVerifier}`, contractInstanceKey(DEPLOYMENT.mldsaVerifier)],
      [`Ed25519 verifier ${DEPLOYMENT.ed25519Verifier}`, contractInstanceKey(DEPLOYMENT.ed25519Verifier)],
    ];
    const res = await server.getLedgerEntries(...keys.map(([, k]) => k));
    const found = new Set(res.entries.map((e) => e.key.toXDR('base64')));
    const missing = keys.filter(([, k]) => !found.has(k.toXDR('base64'))).map(([n]) => n);
    const checkedAt = nowIso();
    return missing.length ? { status: 'missing', missing, checkedAt } : { status: 'ok', ledger: res.latestLedger, checkedAt };
  } catch (e) {
    return { status: 'error', error: describeError(e) };
  }
}

/** Contract ids from the visitor's earlier session that no longer exist on the ledger. */
export async function missingContracts(ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const res = await server.getLedgerEntries(...ids.map(contractInstanceKey));
  const found = new Set(res.entries.map((e) => e.key.toXDR('base64')));
  return ids.filter((id) => !found.has(contractInstanceKey(id).toXDR('base64')));
}
