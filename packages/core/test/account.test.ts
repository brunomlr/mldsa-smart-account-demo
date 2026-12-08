import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Address, xdr } from '@stellar/stellar-sdk';
import { authPayload, compareScVal, externalSigner } from '../src/index.ts';

const contract = (fill: number) => Address.contract(new Uint8Array(32).fill(fill)).toString();
const bytes = (...b: number[]) => xdr.ScVal.scvBytes(new Uint8Array(b));

test('compareScVal follows the host order: type, then content, shorter prefix first', () => {
  assert.ok(compareScVal(xdr.ScVal.scvU32(9), bytes(0)) < 0); // SCV_U32 (3) before SCV_BYTES (13)
  assert.ok(compareScVal(bytes(1, 2), bytes(1, 2, 0)) < 0);
  assert.ok(compareScVal(bytes(2), bytes(1, 9, 9)) > 0); // content before length
  assert.equal(compareScVal(bytes(1, 2), bytes(1, 2)), 0);
  assert.ok(compareScVal(xdr.ScVal.scvSymbol('a'), xdr.ScVal.scvSymbol('b')) < 0);
  assert.ok(compareScVal(new Address(contract(1)).toScVal(), new Address(contract(2)).toScVal()) < 0);
});

test('External signers order by verifier address, then key data', () => {
  const a = externalSigner(contract(1), new Uint8Array(32).fill(0xff));
  const b = externalSigner(contract(2), new Uint8Array(32).fill(0x00));
  const c = externalSigner(contract(2), new Uint8Array(32).fill(0x01));
  assert.ok(compareScVal(a, b) < 0);
  assert.ok(compareScVal(b, c) < 0);
});

test('authPayload sorts the signers map into host order whatever the input order', () => {
  const a = { signer: externalSigner(contract(1), new Uint8Array(32)), sigData: new Uint8Array([1]) };
  const b = { signer: externalSigner(contract(2), new Uint8Array(32)), sigData: new Uint8Array([2]) };
  const p1 = authPayload([b, a], [0]);
  const p2 = authPayload([a, b], [0]);
  assert.equal(p1.toXDR('base64'), p2.toXDR('base64'));
  const json = JSON.stringify(p1.toJson());
  assert.ok(json.indexOf('context_rule_ids') < json.indexOf('signers'));
  assert.ok(json.indexOf('"01"') < json.indexOf('"02"'), 'sig_data of the lower verifier comes first');
  assert.throws(() => authPayload([a, a], [0]), /duplicate signer/);
});
