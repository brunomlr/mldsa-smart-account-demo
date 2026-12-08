import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mnemonicToSeedSync } from '@scure/bip39';
import { Keypair } from '@stellar/stellar-sdk';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { utf8ToBytes } from '@noble/hashes/utils.js';
import {
  MLDSA_CONTEXT, deriveKeys, encodeMldsaSigData, generatePhrase, mldsaFingerprint, mldsaSign, sep5Key,
} from '../src/index.ts';

// SEP-5 "Test 1" vector (stellar-protocol/ecosystem/sep-0005.md).
const SEP5_PHRASE = 'illness spike retreat truth genius clock brain pass fit cave bargain toe';

test('SEP-5 derivation matches the published vector', () => {
  const seed = mnemonicToSeedSync(SEP5_PHRASE);
  assert.equal(Keypair.fromRawEd25519Seed(sep5Key(seed, 0)).publicKey(),
    'GDRXE2BQUC3AZNPVFSCEZ76NJ3WWL25FYFK6RGZGIEKWE4SOOHSUJUJ6');
  assert.equal(Keypair.fromRawEd25519Seed(sep5Key(seed, 1)).publicKey(),
    'GBAW5XGWORWVFE2XTJYDTLDHXTY2Q2MO73HYCGB3XMFMQ562Q2W2GJQX');
});

test('a 24-word phrase derives deterministic keys of the right sizes', () => {
  const phrase = generatePhrase();
  assert.equal(phrase.split(' ').length, 24);
  const a = deriveKeys(phrase);
  const b = deriveKeys(phrase);
  assert.equal(a.feePayer.publicKey(), b.feePayer.publicKey());
  assert.notEqual(a.feePayer.publicKey(), a.ed25519Signer.publicKey());
  assert.deepEqual(a.mldsa.publicKey, b.mldsa.publicKey);
  assert.equal(a.mldsa.publicKey.length, 1952);
  assert.equal(mldsaFingerprint(a.mldsa.publicKey).length, 32);
});

test('ML-DSA signatures verify only with the demo context', () => {
  const { mldsa } = deriveKeys(generatePhrase());
  const digest = sha256(utf8ToBytes('digest'));
  const sig = mldsaSign(digest, mldsa.secretKey);
  assert.equal(sig.length, 3309);
  assert.ok(ml_dsa65.verify(sig, digest, mldsa.publicKey, { context: MLDSA_CONTEXT }));
  assert.ok(!ml_dsa65.verify(sig, digest, mldsa.publicKey));
});

test('sig_data is an XDR ScMap with public_key and signature', () => {
  const xdrBytes = encodeMldsaSigData(new Uint8Array(1952), new Uint8Array(3309));
  // ScVal type SCV_MAP = 17, then 2 entries.
  assert.deepEqual([...xdrBytes.subarray(0, 4)], [0, 0, 0, 17]);
});
