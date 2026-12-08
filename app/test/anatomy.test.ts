// The byte-anatomy decoder, checked against envelopes captured from testnet
// (see fixtures/*.json for the transaction hashes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeAnatomy } from '../src/lib/anatomy.ts';

const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8')) as { hash: string; envelopeXdr: string };
const bytesOf = (a: ReturnType<typeof decodeAnatomy>, id: string) => a.segments.find((s) => s.id === id)?.bytes ?? 0;
const sum = (a: ReturnType<typeof decodeAnatomy>) => a.segments.reduce((n, s) => n + s.bytes, 0);

test('ML-DSA-only transfer: 1,952-byte key, 3,309-byte signature, 64-byte envelope signature', () => {
  const a = decodeAnatomy(fixture('mldsa-transfer').envelopeXdr);
  assert.equal(a.total, 6708);
  assert.equal(sum(a), a.total);
  assert.equal(bytesOf(a, 'mldsaPublicKey'), 1952);
  assert.equal(bytesOf(a, 'mldsaSignature'), 3309);
  assert.equal(bytesOf(a, 'envelopeSignature'), 64);
  assert.equal(bytesOf(a, 'ed25519AuthSignature'), 0);
  assert.equal(a.mldsaSigners, 1);
  assert.equal(a.envelopeSignatures, 1);
});

test('Ed25519 baseline transfer: no ML-DSA bytes, one 64-byte signer signature', () => {
  const a = decodeAnatomy(fixture('ed25519-transfer').envelopeXdr);
  assert.equal(a.total, 1440);
  assert.equal(sum(a), a.total);
  assert.equal(bytesOf(a, 'mldsaPublicKey'), 0);
  assert.equal(bytesOf(a, 'ed25519AuthSignature'), 64);
  assert.equal(bytesOf(a, 'envelopeSignature'), 64);
});

test('hybrid transfer: both signer signatures are found', () => {
  const a = decodeAnatomy(fixture('hybrid-transfer').envelopeXdr);
  assert.equal(a.total, 7056);
  assert.equal(sum(a), a.total);
  assert.equal(bytesOf(a, 'mldsaPublicKey'), 1952);
  assert.equal(bytesOf(a, 'mldsaSignature'), 3309);
  assert.equal(bytesOf(a, 'ed25519AuthSignature'), 64);
  assert.equal(a.mldsaSigners, 1);
  assert.equal(a.ed25519AuthSigners, 1);
});

test('every segment is positive and header absorbs only framing', () => {
  for (const name of ['mldsa-transfer', 'ed25519-transfer', 'hybrid-transfer']) {
    const a = decodeAnatomy(fixture(name).envelopeXdr);
    for (const s of a.segments) assert.ok(s.bytes > 0, `${name} ${s.id}`);
    assert.ok(bytesOf(a, 'header') < 300, `${name} header ${bytesOf(a, 'header')}`);
  }
});
