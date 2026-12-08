// Hybrid signers on testnet, two ways:
//   A. An account created with ML-DSA-65 and Ed25519 signers in one rule and no
//      policies: both must sign.
//   B. An account created with ML-DSA-65 only, then `add_signer` adds the
//      Ed25519 signer (authorized by ML-DSA through the same pipeline). After
//      that, ML-DSA alone is rejected and both signatures land.
// Every result printed comes from the network.
//
// Run: npm run hybrid   (after npm run build:contracts && npm run deploy)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bytesToHex } from '@noble/hashes/utils.js';
import { scValToNative } from '@stellar/stellar-sdk';
import {
  type AccountSigner, SimulationError, addSignerOp, assertTestnet, deploySmartAccount, deriveKeys,
  ed25519AccountSigner, fundWithFriendbot, generatePhrase, getContextRule, landedMetrics,
  mldsaAccountSigner, runSmartAccountCall, simulateSmartAccountCall, testnetServer, transactionCpu,
  transferFromClassic, transferOp,
} from '../packages/core/src/index.ts';
import { DEPLOYMENTS, SECRETS_DIR } from './paths.ts';

const XLM = 10_000_000n;
const FUND = 100n * XLM;
const SEND = 10n * XLM;

if (!existsSync(DEPLOYMENTS)) throw new Error('deployments/testnet.json missing: run npm run deploy first');
const deployments = JSON.parse(readFileSync(DEPLOYMENTS, 'utf8'));
const accountWasm = Buffer.from(deployments.wasmHashes.account, 'hex');
const { mldsaVerifier, ed25519Verifier } = deployments.contracts;

const server = testnetServer();
console.log(`testnet, protocol ${await assertTestnet(server)}`);

const phrase = generatePhrase();
mkdirSync(SECRETS_DIR, { recursive: true });
const secretsFile = join(SECRETS_DIR, `hybrid-${Date.now()}.json`);
writeFileSync(secretsFile, `${JSON.stringify({ note: 'testnet only', phrase }, null, 2)}\n`, { mode: 0o600 });
console.log(`phrase saved to ${secretsFile}`);
const keys = deriveKeys(phrase);
const feePayer = keys.feePayer.publicKey();
await fundWithFriendbot(server, feePayer);
console.log(`fee payer ${feePayer} funded`);

const mldsa = mldsaAccountSigner(mldsaVerifier, keys.mldsa);
const ed = ed25519AccountSigner(ed25519Verifier, keys.ed25519Signer);

// A. Both signers from the start
console.log('\n[A] Account created with ML-DSA-65 + Ed25519 in one rule, no policies');
const a = await deploySmartAccount(server, keys.feePayer, accountWasm, [mldsa.signer, ed.signer]);
console.log(`account ${a.contractId}  deploy tx ${a.landed.txHash}`);
await printRule(a.contractId);
console.log(`funding tx ${(await transferFromClassic(server, keys.feePayer, a.contractId, FUND)).txHash}`);
await expectRejected(a.contractId, [mldsa], 'ML-DSA alone');
await expectRejected(a.contractId, [ed], 'Ed25519 alone');
const aBoth = await transfer(a.contractId, [mldsa, ed], 'ML-DSA + Ed25519');

// B. ML-DSA only, then add_signer
console.log('\n[B] Account created with ML-DSA-65 only, then add_signer(Ed25519)');
const b = await deploySmartAccount(server, keys.feePayer, accountWasm, [mldsa.signer]);
console.log(`account ${b.contractId}  deploy tx ${b.landed.txHash}`);
await printRule(b.contractId);
console.log(`funding tx ${(await transferFromClassic(server, keys.feePayer, b.contractId, FUND)).txHash}`);
const added = await runSmartAccountCall({
  server, feePayer: keys.feePayer, account: b.contractId, op: addSignerOp(b.contractId, ed.signer),
  signers: [mldsa], crossCheck: true,
});
console.log(`add_signer tx ${added.landed.txHash} (authorized by ML-DSA), returned signer id ${scValToNative(added.landed.returnValue!)}`);
await printRule(b.contractId);
await expectRejected(b.contractId, [mldsa], 'ML-DSA alone after add_signer');
const bBoth = await transfer(b.contractId, [mldsa, ed], 'ML-DSA + Ed25519 after add_signer');

console.log('\nsummary');
console.log(`A hybrid-from-start transfer  ${aBoth.hash}  ${aBoth.envelopeBytes} bytes  fee ${aBoth.feeCharged}  cpu ${aBoth.cpu.toLocaleString('en-US')}`);
console.log(`B add_signer                  ${added.landed.txHash}`);
console.log(`B hybrid transfer             ${bBoth.hash}  ${bBoth.envelopeBytes} bytes  fee ${bBoth.feeCharged}  cpu ${bBoth.cpu.toLocaleString('en-US')}`);

async function printRule(account: string) {
  const rule = await getContextRule(server, feePayer, account);
  console.log(`rule ${rule.id} "${rule.name}" ${rule.contextType}, policies [${rule.policies.join(', ')}], ${rule.signers.length} signer(s):`);
  for (const s of rule.signers) {
    const which = s.verifier === mldsaVerifier ? 'ML-DSA verifier' : s.verifier === ed25519Verifier ? 'Ed25519 verifier' : s.verifier;
    console.log(`  ${s.kind}(${which}, ${bytesToHex(s.keyData!)})`);
  }
}

async function expectRejected(account: string, signers: AccountSigner[], label: string) {
  try {
    await simulateSmartAccountCall({ server, feePayer, account, op: transferOp(account, feePayer, SEND), signers });
  } catch (err) {
    if (!(err instanceof SimulationError)) throw err;
    console.log(`${label}: rejected by simulation`);
    console.log(`  ${err.hostError.split('\n')[0]}`);
    for (const e of err.errorEvents) console.log(`  event: ${e}`);
    return;
  }
  throw new Error(`${label}: UNEXPECTEDLY ACCEPTED`);
}

async function transfer(account: string, signers: AccountSigner[], label: string) {
  const { landed, simulation, signed } = await runSmartAccountCall({
    server, feePayer: keys.feePayer, account, op: transferOp(account, feePayer, SEND), signers, crossCheck: true,
  });
  const m = landedMetrics(landed);
  const cpu = transactionCpu(landed, simulation).instructions;
  console.log(`${label}: landed ${m.hash} (ledger ${m.ledger}), ${signed.signatures.length} signatures, ${m.envelopeBytes} bytes, fee ${m.feeCharged}`);
  return { ...m, cpu };
}
