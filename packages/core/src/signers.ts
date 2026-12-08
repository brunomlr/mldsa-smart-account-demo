// Signers of an OpenZeppelin smart account. Each is `Signer::External(verifier, key_data)`
// plus the code that signs the account digest and encodes `sig_data` for that verifier.
import { Keypair, xdr } from '@stellar/stellar-sdk';
import { externalSigner } from './account.ts';
import { encodeMldsaSigData, mldsaFingerprint, mldsaSign } from './mldsa.ts';

export type SignerScheme = 'ml-dsa-65' | 'ed25519';

export interface AccountSigner {
  scheme: SignerScheme;
  /** The `Signer` value stored in the account's context rule. */
  signer: xdr.ScVal;
  /** Raw signature over the 32-byte account digest. */
  signDigest(digest: Uint8Array): Uint8Array;
  /** `sig_data` the verifier receives for a raw signature. */
  encodeSigData(signature: Uint8Array): Uint8Array;
}

/** ML-DSA-65 through our verifier: key_data = sha256(public key), sig_data = XDR { public_key, signature }. */
export function mldsaAccountSigner(
  verifier: string,
  key: { publicKey: Uint8Array; secretKey: Uint8Array },
): AccountSigner {
  return {
    scheme: 'ml-dsa-65',
    signer: externalSigner(verifier, mldsaFingerprint(key.publicKey)),
    signDigest: (digest) => mldsaSign(digest, key.secretKey),
    encodeSigData: (signature) => encodeMldsaSigData(key.publicKey, signature),
  };
}

/** The OpenZeppelin Ed25519 verifier: key_data = 32-byte key, sig_data = the 64-byte signature. */
export function ed25519AccountSigner(verifier: string, keypair: Keypair): AccountSigner {
  return {
    scheme: 'ed25519',
    signer: externalSigner(verifier, keypair.rawPublicKey()),
    signDigest: (digest) => keypair.sign(digest),
    encodeSigData: (signature) => signature,
  };
}

/**
 * The same signer, except that one bit of every signature it makes is flipped
 * before encoding. Used to show that the verifier rejects a forged signature.
 */
export function tamperedSigner(inner: AccountSigner, byteIndex: number): AccountSigner {
  return {
    ...inner,
    signDigest: (digest) => {
      const sig = inner.signDigest(digest);
      if (byteIndex >= sig.length) throw new Error(`byte ${byteIndex} is outside a ${sig.length}-byte signature`);
      sig[byteIndex] ^= 0x01;
      return sig;
    },
  };
}
