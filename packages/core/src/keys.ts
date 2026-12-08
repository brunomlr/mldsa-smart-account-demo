// Key derivation for the demo. One 24-word phrase yields three keys:
//
//   fee payer         Ed25519, SEP-5 path m/44'/148'/0'
//   ML-DSA-65 key     seed = HKDF-SHA256(bip39Seed, salt = empty,
//                                        info = "stellar-mldsa-demo/ml-dsa-65/v1", 32 bytes)
//   baseline signer   Ed25519, SEP-5 path m/44'/148'/1'
//
// The ML-DSA step is specific to this demo. It is not a standard.
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256, sha512 } from '@noble/hashes/sha2.js';
import { utf8ToBytes } from '@noble/hashes/utils.js';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { Keypair } from '@stellar/stellar-sdk';

export const MLDSA_SEED_INFO = 'stellar-mldsa-demo/ml-dsa-65/v1';

export interface DemoKeys {
  feePayer: Keypair;
  ed25519Signer: Keypair;
  mldsa: { publicKey: Uint8Array; secretKey: Uint8Array };
}

/** A new 24-word BIP-39 phrase (256 bits of entropy). */
export function generatePhrase(): string {
  return generateMnemonic(wordlist, 256);
}

export function deriveKeys(phrase: string): DemoKeys {
  if (!validateMnemonic(phrase, wordlist)) throw new Error('invalid BIP-39 phrase');
  const seed = mnemonicToSeedSync(phrase); // 64 bytes, empty BIP-39 passphrase
  const mldsaSeed = hkdf(sha256, seed, new Uint8Array(0), utf8ToBytes(MLDSA_SEED_INFO), 32);
  return {
    feePayer: Keypair.fromRawEd25519Seed(sep5Key(seed, 0)),
    ed25519Signer: Keypair.fromRawEd25519Seed(sep5Key(seed, 1)),
    mldsa: ml_dsa65.keygen(mldsaSeed),
  };
}

/** SLIP-10 Ed25519 derivation along m/44'/148'/account' (SEP-5). */
export function sep5Key(seed: Uint8Array, account: number): Uint8Array {
  let I = hmac(sha512, utf8ToBytes('ed25519 seed'), seed);
  for (const index of [44, 148, account]) {
    const data = new Uint8Array(37); // 0x00 || key || ser32(index + 2^31)
    data.set(I.subarray(0, 32), 1);
    new DataView(data.buffer).setUint32(33, (index | 0x80000000) >>> 0);
    I = hmac(sha512, I.subarray(32), data);
  }
  return I.slice(0, 32);
}
