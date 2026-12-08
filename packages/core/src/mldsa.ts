// ML-DSA-65 signing in the wire format our verifier contract expects
// (shared with Starseal, Perch and Nido).
import { sha256 } from '@noble/hashes/sha2.js';
import { utf8ToBytes } from '@noble/hashes/utils.js';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { xdr } from '@stellar/stellar-sdk';

/** FIPS 204 context string bound into every signature. */
export const MLDSA_CONTEXT = utf8ToBytes('nido-mldsa-v1');
export const MLDSA_PUBLIC_KEY_LEN = 1952;
export const MLDSA_SIGNATURE_LEN = 3309;

/** The `key_data` an account stores: SHA-256 of the public key. */
export function mldsaFingerprint(publicKey: Uint8Array): Uint8Array {
  return sha256(publicKey);
}

/** Pure ML-DSA-65 signature (hedged, the library default) with the demo context. */
export function mldsaSign(message: Uint8Array, secretKey: Uint8Array): Uint8Array {
  return ml_dsa65.sign(message, secretKey, { context: MLDSA_CONTEXT });
}

/** `sig_data`: XDR of the contract struct `SigData { public_key, signature }`. */
export function encodeMldsaSigData(publicKey: Uint8Array, signature: Uint8Array): Uint8Array {
  // A contracttype struct is an ScMap keyed by field name, keys in sorted order.
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('public_key'), val: xdr.ScVal.scvBytes(publicKey) }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('signature'), val: xdr.ScVal.scvBytes(signature) }),
  ]).toXDR();
}
