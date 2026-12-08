// Byte anatomy of a landed Soroban transaction, decoded from its own envelope
// XDR. Every byte of the envelope is assigned to exactly one segment, so the
// segments sum to the envelope size.
import { xdr } from '@stellar/stellar-sdk';

export type SegmentId =
  | 'mldsaPublicKey'
  | 'mldsaSignature'
  | 'ed25519AuthSignature'
  | 'envelopeSignature'
  | 'authRest'
  | 'call'
  | 'resources'
  | 'header';

export interface Segment {
  id: SegmentId;
  label: string;
  bytes: number;
  /** Which scheme protects these bytes, when they are signature material. */
  scheme: 'ml-dsa-65' | 'ed25519' | null;
  detail: string;
}

export interface Anatomy {
  total: number;
  segments: Segment[];
  /** Counts found while decoding. */
  mldsaSigners: number;
  ed25519AuthSigners: number;
  envelopeSignatures: number;
}

const LABELS: Record<SegmentId, { label: string; scheme: Segment['scheme']; detail: string }> = {
  mldsaPublicKey: { label: 'ML-DSA-65 public key', scheme: 'ml-dsa-65', detail: 'Carried in sig_data on every transaction; the account stores only its SHA-256.' },
  mldsaSignature: { label: 'ML-DSA-65 signature', scheme: 'ml-dsa-65', detail: 'Signs the 32-byte account digest. Checked by the verifier contract through the host function.' },
  ed25519AuthSignature: { label: 'Ed25519 signer signature', scheme: 'ed25519', detail: 'A smart-account signer using the OpenZeppelin Ed25519 verifier.' },
  envelopeSignature: { label: 'Ed25519 envelope signature', scheme: 'ed25519', detail: 'The fee payer (a classic G-account) signs the whole transaction.' },
  authRest: { label: 'Authorization entry, other', scheme: null, detail: 'Credentials, nonce, expiry ledger, the invocation tree, AuthPayload and sig_data framing.' },
  call: { label: 'Contract call', scheme: null, detail: 'The host function: contract address, function name and arguments.' },
  resources: { label: 'Soroban resources', scheme: null, detail: 'SorobanTransactionData: ledger footprint, CPU and I/O limits, resource fee.' },
  header: { label: 'Transaction header and framing', scheme: null, detail: 'Source account, fee, sequence number, time bounds, memo, signature hints and XDR length prefixes.' },
};

/** Decodes a base64 TransactionEnvelope and splits its bytes into segments. */
export function decodeAnatomy(envelopeXdrBase64: string): Anatomy {
  const env = xdr.TransactionEnvelope.fromXDR(envelopeXdrBase64, 'base64');
  const total = env.toXDR().length;
  if (env.type !== 'envelopeTypeTx') throw new Error(`unsupported envelope type ${env.type}`);
  const { tx, signatures } = env.v1;

  const sizes: Record<SegmentId, number> = {
    mldsaPublicKey: 0, mldsaSignature: 0, ed25519AuthSignature: 0, envelopeSignature: 0,
    authRest: 0, call: 0, resources: 0, header: 0,
  };
  let mldsaSigners = 0;
  let ed25519AuthSigners = 0;

  for (const s of signatures) sizes.envelopeSignature += s.signature.toBytes().length;
  if (tx.ext.type === 'sorobanData') sizes.resources += tx.ext.sorobanData.toXDR().length;

  for (const op of tx.operations) {
    if (op.body.type !== 'invokeHostFunction') continue;
    const { hostFunction, auth } = op.body.invokeHostFunctionOp;
    sizes.call += hostFunction.toXDR().length;
    for (const entry of auth) {
      let crypto = 0;
      for (const sigData of signerSigData(entry)) {
        const mldsa = decodeMldsaSigData(sigData);
        if (mldsa) {
          sizes.mldsaPublicKey += mldsa.publicKey;
          sizes.mldsaSignature += mldsa.signature;
          crypto += mldsa.publicKey + mldsa.signature;
          mldsaSigners++;
        } else if (sigData.length === 64) {
          sizes.ed25519AuthSignature += 64;
          crypto += 64;
          ed25519AuthSigners++;
        }
      }
      sizes.authRest += entry.toXDR().length - crypto;
    }
  }

  const assigned = Object.values(sizes).reduce((a, b) => a + b, 0);
  sizes.header = total - assigned;
  if (sizes.header < 0) throw new Error('segments exceed the envelope size');

  const order: SegmentId[] = [
    'envelopeSignature', 'mldsaPublicKey', 'mldsaSignature', 'ed25519AuthSignature',
    'authRest', 'call', 'resources', 'header',
  ];
  return {
    total,
    segments: order.filter((id) => sizes[id] > 0).map((id) => ({ id, bytes: sizes[id], ...LABELS[id] })),
    mldsaSigners,
    ed25519AuthSigners,
    envelopeSignatures: signatures.length,
  };
}

/** The sig_data values in an entry's AuthPayload { context_rule_ids, signers: Map<Signer, Bytes> }. */
function signerSigData(entry: xdr.SorobanAuthorizationEntry): Uint8Array[] {
  const c = entry.credentials;
  const signature =
    c.type === 'sorobanCredentialsAddress' ? c.address.signature
    : c.type === 'sorobanCredentialsAddressV2' ? c.addressV2.signature
    : null;
  if (!signature || signature.type !== 'scvMap' || !signature.map) return [];
  const signers = signature.map.find((e) => e.key.type === 'scvSymbol' && e.key.sym.toString() === 'signers');
  if (!signers || signers.val.type !== 'scvMap' || !signers.val.map) return [];
  return signers.val.map.flatMap((e) => (e.val.type === 'scvBytes' ? [e.val.bytes.toBytes()] : []));
}

/** sig_data of the ML-DSA verifier: XDR of { public_key: Bytes, signature: Bytes }. */
function decodeMldsaSigData(sigData: Uint8Array): { publicKey: number; signature: number } | null {
  let v: xdr.ScVal;
  try {
    v = xdr.ScVal.fromXDR(sigData);
  } catch {
    return null;
  }
  if (v.type !== 'scvMap' || !v.map) return null;
  const field = (name: string) => {
    const e = v.type === 'scvMap' ? v.map?.find((m) => m.key.type === 'scvSymbol' && m.key.sym.toString() === name) : undefined;
    return e && e.val.type === 'scvBytes' ? e.val.bytes.toBytes().length : null;
  };
  const publicKey = field('public_key');
  const signature = field('signature');
  return publicKey !== null && signature !== null ? { publicKey, signature } : null;
}
