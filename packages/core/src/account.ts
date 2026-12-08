// The OpenZeppelin smart account (stellar-contracts v0.9.0-rc.1, multisig example):
// encoding of its contract types, deployment, signer management and ledger reads.
import { Address, Contract, Keypair, nativeToScVal, rpc, scValToNative, xdr } from '@stellar/stellar-sdk';
import { sha256 } from '@noble/hashes/sha2.js';
import { deployContract, readContract } from './tx.ts';

/** The rule the account constructor creates. Rule ids start at 0. */
export const DEFAULT_RULE_ID = 0;

const sym = (s: string) => xdr.ScVal.scvSymbol(s);
const u32Vec = (ids: number[]) => xdr.ScVal.scvVec(ids.map((id) => xdr.ScVal.scvU32(id)));

/** `Signer::External(verifier, key_data)`: an enum tuple variant is a vec of [name, ...fields]. */
export function externalSigner(verifier: string, keyData: Uint8Array): xdr.ScVal {
  return xdr.ScVal.scvVec([sym('External'), new Address(verifier).toScVal(), xdr.ScVal.scvBytes(keyData)]);
}

/** `AuthDigestPreimage { account, signature_payload, context_rule_ids }`, fields in sorted order. */
export function authDigestPreimage(account: string, signaturePayload: Uint8Array, ruleIds: number[]): xdr.ScVal {
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: sym('account'), val: new Address(account).toScVal() }),
    new xdr.ScMapEntry({ key: sym('context_rule_ids'), val: u32Vec(ruleIds) }),
    new xdr.ScMapEntry({ key: sym('signature_payload'), val: xdr.ScVal.scvBytes(signaturePayload) }),
  ]);
}

/** What External signers sign: sha256(XDR(AuthDigestPreimage)). */
export function authDigest(account: string, signaturePayload: Uint8Array, ruleIds: number[]): Uint8Array {
  return sha256(authDigestPreimage(account, signaturePayload, ruleIds).toXDR());
}

/** The same digest computed by the account contract itself (read call, nothing submitted). */
export async function readAuthDigest(
  server: rpc.Server,
  sourcePublicKey: string,
  account: string,
  signaturePayload: Uint8Array,
  ruleIds: number[],
): Promise<Uint8Array> {
  const preimage = authDigestPreimage(account, signaturePayload, ruleIds);
  const ret = await readContract(server, sourcePublicKey, account, 'auth_digest', preimage);
  return new Uint8Array(scValToNative(ret));
}

/**
 * Total order of ScVal values as the Soroban host compares them: the derived
 * `Ord` of the XDR types. Unions compare by discriminant first, then by their
 * arm; structs field by field in declaration order; byte strings and vectors
 * lexicographically, a shorter prefix first; an absent optional first.
 * The host rejects an ScMap whose keys are not strictly increasing in this order.
 */
export function compareScVal(a: xdr.ScVal, b: xdr.ScVal): number {
  return compareWire(a.toXdrObject(), b.toXdrObject());
}

function compareWire(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  if (a instanceof Uint8Array && b instanceof Uint8Array) return compareSeq([...a], [...b]);
  if (Array.isArray(a) && Array.isArray(b)) return compareSeq(a, b);
  if (typeof a === 'bigint' || typeof a === 'number' || typeof a === 'boolean') {
    const x = typeof a === 'boolean' ? Number(a) : a;
    const y = typeof b === 'boolean' ? Number(b) : (b as bigint | number);
    return x < y ? -1 : x > y ? 1 : 0;
  }
  if (typeof a === 'object' && typeof b === 'object') {
    // XdrString (symbols, strings) carries its bytes.
    if (isXdrString(a) && isXdrString(b)) {
      return compareWire((a as { bytes: Uint8Array }).bytes, (b as { bytes: Uint8Array }).bytes);
    }
    const ra = a as Record<string, unknown>;
    const rb = b as Record<string, unknown>;
    // Union: discriminant first. Struct: fields in declaration order.
    for (const k of Object.keys(ra)) {
      const c = compareWire(ra[k], rb[k]);
      if (c !== 0) return c;
    }
    return 0;
  }
  throw new Error(`cannot compare ${typeof a} with ${typeof b}`);
}

function isXdrString(v: object): v is { bytes: Uint8Array } {
  return typeof (v as { toStringStrict?: unknown }).toStringStrict === 'function' && (v as { bytes?: unknown }).bytes instanceof Uint8Array;
}

function compareSeq(a: unknown[], b: unknown[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const c = compareWire(a[i], b[i]);
    if (c !== 0) return c;
  }
  return a.length - b.length;
}

/** One signer's contribution to an authorization: its `Signer` value and its `sig_data`. */
export interface SignerSignature {
  signer: xdr.ScVal;
  sigData: Uint8Array;
}

/**
 * `AuthPayload { context_rule_ids, signers: Map<Signer, Bytes> }`, the
 * signature value the account's `__check_auth` decodes. The signers map is
 * sorted into the host's key order, so any number of signers can sign.
 */
export function authPayload(signatures: SignerSignature[], ruleIds: number[]): xdr.ScVal {
  const sorted = [...signatures].sort((x, y) => compareScVal(x.signer, y.signer));
  for (let i = 1; i < sorted.length; i++) {
    if (compareScVal(sorted[i - 1].signer, sorted[i].signer) === 0) throw new Error('duplicate signer in AuthPayload');
  }
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: sym('context_rule_ids'), val: u32Vec(ruleIds) }),
    new xdr.ScMapEntry({
      key: sym('signers'),
      val: xdr.ScVal.scvMap(
        sorted.map(({ signer, sigData }) => new xdr.ScMapEntry({ key: signer, val: xdr.ScVal.scvBytes(sigData) })),
      ),
    }),
  ]);
}

/** Deploys an account whose default rule holds `signers` and no policies. */
export async function deploySmartAccount(
  server: rpc.Server,
  feePayer: Keypair,
  accountWasmHash: Uint8Array,
  signers: xdr.ScVal[],
  ruleName = 'default',
) {
  return deployContract(server, feePayer, accountWasmHash, [
    nativeToScVal(ruleName, { type: 'string' }),
    xdr.ScVal.scvVec(signers),
    xdr.ScVal.scvMap([]), // policies: none, so every signer in the rule must sign
  ]);
}

/**
 * `add_signer(context_rule_id, signer)` on the account itself. The account
 * calls `require_auth` on its own address, so this operation needs an
 * authorization entry signed by the account's current signers, through the
 * same pipeline as a transfer.
 */
export function addSignerOp(account: string, signer: xdr.ScVal, ruleId = DEFAULT_RULE_ID): xdr.Operation {
  return new Contract(account).call('add_signer', xdr.ScVal.scvU32(ruleId), signer);
}

export interface ContextRule {
  id: number;
  name: string;
  contextType: string;
  signers: { kind: string; verifier?: string; keyData?: Uint8Array; address?: string }[];
  signerIds: number[];
  policies: string[];
  validUntil: number | null;
  raw: xdr.ScVal;
}

/** Reads a context rule back from the ledger with `get_context_rule`. */
export async function getContextRule(
  server: rpc.Server,
  sourcePublicKey: string,
  account: string,
  ruleId = DEFAULT_RULE_ID,
): Promise<ContextRule> {
  const raw = await readContract(server, sourcePublicKey, account, 'get_context_rule', xdr.ScVal.scvU32(ruleId));
  const rule = scValToNative(raw);
  return {
    id: rule.id,
    name: rule.name,
    contextType: rule.context_type[0],
    signers: rule.signers.map(([kind, a, b]: [string, string, Uint8Array]) =>
      kind === 'External' ? { kind, verifier: a, keyData: new Uint8Array(b) } : { kind, address: a },
    ),
    signerIds: rule.signer_ids,
    policies: rule.policies,
    validUntil: rule.valid_until ?? null,
    raw,
  };
}
