// End-to-end spike on Stellar testnet: an unmodified OpenZeppelin smart account
// controlled by an ML-DSA-65 signer, compared with the same account program
// controlled by an Ed25519 signer. Every number printed comes from the network.
//
// Run: npm run spike   (after npm run build:contracts && npm run deploy)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bytesToHex } from '@noble/hashes/utils.js';
import {
  type AccountSigner, type TxMetrics, SimulationError, assertTestnet, deploySmartAccount, deriveKeys,
  ed25519AccountSigner, fundWithFriendbot, generatePhrase, getContextRule, landedMetrics,
  mldsaAccountSigner, mldsaFingerprint, rentChanges, runSmartAccountCall, simulateSmartAccountCall,
  tamperedSigner, testnetServer, transactionCpu, transferFromClassic, transferOp, xlmBalance,
} from '../packages/core/src/index.ts';
import { DEPLOYMENTS, SECRETS_DIR } from './paths.ts';

const XLM = 10_000_000n; // stroops
const FUND = 100n * XLM;
const SEND = 10n * XLM;

const step = (n: number | string, title: string) => console.log(`\n[${n}] ${title}`);
const fmtXlm = (stroops: bigint) => `${stroops / XLM}.${(stroops % XLM).toString().padStart(7, '0')} XLM`;

if (!existsSync(DEPLOYMENTS)) throw new Error('deployments/testnet.json missing: run npm run deploy first');
const deployments = JSON.parse(readFileSync(DEPLOYMENTS, 'utf8'));
const accountWasm = Buffer.from(deployments.wasmHashes.account, 'hex');
const { mldsaVerifier, ed25519Verifier } = deployments.contracts;

const server = testnetServer();
console.log(`testnet, protocol ${await assertTestnet(server)}`);

// 1. Keys
step(1, 'Generate a 24-word phrase and derive keys');
const phrase = generatePhrase();
mkdirSync(SECRETS_DIR, { recursive: true });
const secretsFile = join(SECRETS_DIR, `spike-${Date.now()}.json`);
writeFileSync(secretsFile, `${JSON.stringify({ note: 'testnet only', phrase }, null, 2)}\n`, { mode: 0o600 });
const keys = deriveKeys(phrase);
console.log(`phrase (testnet only, also saved to ${secretsFile}):\n  ${phrase}`);
console.log(`fee payer        m/44'/148'/0'  ${keys.feePayer.publicKey()}`);
console.log(`Ed25519 signer   m/44'/148'/1'  ${keys.ed25519Signer.publicKey()}`);
console.log(`ML-DSA-65 key    HKDF seed      public key ${keys.mldsa.publicKey.length} bytes, sha256 ${bytesToHex(mldsaFingerprint(keys.mldsa.publicKey))}`);

// 2. Fee payer
step(2, 'Fund the fee payer with Friendbot');
await fundWithFriendbot(server, keys.feePayer.publicKey());
console.log(`fee payer balance ${fmtXlm(await xlmBalance(server, keys.feePayer.publicKey(), keys.feePayer.publicKey()))}`);

// 3. ML-DSA account
step(3, 'Deploy a smart account whose only signer is External(ML-DSA verifier, sha256(public key))');
const mldsa = mldsaAccountSigner(mldsaVerifier, keys.mldsa);
const mldsaAccount = await deploySmartAccount(server, keys.feePayer, accountWasm, [mldsa.signer]);
console.log(`account ${mldsaAccount.contractId}`);
console.log(`deploy tx ${mldsaAccount.landed.txHash}`);

// 4. Rule read back from the ledger
step(4, 'Read the default context rule back from the ledger (get_context_rule 0)');
const rule = await getContextRule(server, keys.feePayer.publicKey(), mldsaAccount.contractId);
console.log(`rule ${rule.id} "${rule.name}" type ${rule.contextType}, policies [${rule.policies.join(', ')}]`);
for (const s of rule.signers) {
  console.log(`signer ${s.kind}(verifier ${s.verifier}, key_data ${bytesToHex(s.keyData!)} [${s.keyData!.length} bytes])`);
}
const stored = rule.signers[0];
if (stored.verifier !== mldsaVerifier || bytesToHex(stored.keyData!) !== bytesToHex(mldsaFingerprint(keys.mldsa.publicKey))) {
  throw new Error('stored signer does not match the ML-DSA key');
}

// 5. Fund the account
step(5, `Fund the smart account with ${fmtXlm(FUND)} through the native SAC`);
const funding = await transferFromClassic(server, keys.feePayer, mldsaAccount.contractId, FUND);
console.log(`funding tx ${funding.txHash}`);
console.log(`account balance ${fmtXlm(await xlmBalance(server, keys.feePayer.publicKey(), mldsaAccount.contractId))}`);

// 6. ML-DSA-authorized transfer
step(6, `Transfer ${fmtXlm(SEND)} FROM the smart account, authorized by ML-DSA-65`);
const destination = keys.feePayer.publicKey();
const mldsaTx = await transferFromSmartAccount(mldsaAccount.contractId, mldsa);
console.log(`account balance after ${fmtXlm(await xlmBalance(server, keys.feePayer.publicKey(), mldsaAccount.contractId))}`);

// 7. Forgery
step(7, 'Negative test: flip one byte of the ML-DSA signature');
try {
  await simulateSmartAccountCall({
    server, feePayer: keys.feePayer.publicKey(), account: mldsaAccount.contractId,
    op: transferOp(mldsaAccount.contractId, destination, SEND), signers: [tamperedSigner(mldsa, 1000)],
  });
  throw new Error('FORGED SIGNATURE WAS ACCEPTED');
} catch (err) {
  if (!(err instanceof SimulationError)) throw err;
  console.log('rejected by simulation, host error:');
  console.log(indent(err.hostError));
  console.log('error diagnostic events:');
  for (const e of err.errorEvents) console.log(indent(e));
}

// 8. Ed25519 baseline
step(8, 'Baseline: same account program, only signer External(Ed25519 verifier, Ed25519 public key)');
const ed = ed25519AccountSigner(ed25519Verifier, keys.ed25519Signer);
const edAccount = await deploySmartAccount(server, keys.feePayer, accountWasm, [ed.signer]);
console.log(`account ${edAccount.contractId}`);
console.log(`deploy tx ${edAccount.landed.txHash}`);
const edFunding = await transferFromClassic(server, keys.feePayer, edAccount.contractId, FUND);
console.log(`funding tx ${edFunding.txHash}`);
const edTx = await transferFromSmartAccount(edAccount.contractId, ed);

// 9. Second transfer from each account (rent comparison)
step(9, 'Second transfer from each account, to compare the fee split with the first');
const mldsaTx2 = await transferFromSmartAccount(mldsaAccount.contractId, mldsa);
const edTx2 = await transferFromSmartAccount(edAccount.contractId, ed);

// 10. Metrics
step(10, 'Metrics of the four transfers (from the network)');
const cols: [string, Measured][] = [
  ['ML-DSA #1', mldsaTx], ['ML-DSA #2', mldsaTx2], ['Ed25519 #1', edTx], ['Ed25519 #2', edTx2],
];
const rows: [string, (m: Measured) => string][] = [
  ['tx hash', (m) => m.hash],
  ['ledger', (m) => String(m.ledger)],
  ['fee charged (stroops)', (m) => String(m.feeCharged)],
  ['  inclusion', (m) => String(m.fee?.inclusion)],
  ['  non-refundable', (m) => String(m.fee?.nonRefundable)],
  ['  refundable', (m) => String(m.fee?.refundable)],
  ['    of which rent', (m) => String(m.fee?.rent)],
  ['envelope size (bytes)', (m) => String(m.envelopeBytes)],
  ['CPU instructions', (m) => m.cpu.instructions.toLocaleString('en-US')],
  ['CPU source', (m) => m.cpu.source],
];
console.log(''.padEnd(24) + cols.map(([n]) => n.padEnd(20)).join(''));
for (const [label, f] of rows) {
  if (label === 'tx hash') {
    for (const [n, m] of cols) console.log(`${'tx hash'.padEnd(24)}${n.padEnd(12)}${f(m)}`);
    continue;
  }
  console.log(label.padEnd(24) + cols.map(([, m]) => f(m).padEnd(20)).join(''));
}
for (const [n, m] of cols) {
  console.log(`\nentries whose TTL changed in ${n} (${m.hash.slice(0, 8)}…):`);
  for (const r of m.rent) {
    const before = r.liveUntilBefore === null ? 'new' : String(r.liveUntilBefore);
    console.log(`  ${r.durability.padEnd(10)} live until ${before} -> ${r.liveUntilAfter} (+${r.liveUntilAfter - (r.liveUntilBefore ?? m.ledger)} ledgers)  ${r.key}`);
  }
  if (m.rent.length === 0) console.log('  none');
}

type Measured = TxMetrics & { cpu: ReturnType<typeof transactionCpu>; rent: ReturnType<typeof rentChanges> };

async function transferFromSmartAccount(account: string, signer: AccountSigner): Promise<Measured> {
  const { signed, simulation, landed } = await runSmartAccountCall({
    server, feePayer: keys.feePayer, account, op: transferOp(account, destination, SEND),
    signers: [signer], crossCheck: true,
  });
  console.log(`signature payload ${bytesToHex(signed.signaturePayload)} (valid until ledger ${signed.validUntilLedger})`);
  console.log(`auth digest       ${bytesToHex(signed.digest)} (matches the account's auth_digest)`);
  console.log(`sig_data          ${signed.signatures[0].sigData.length} bytes`);
  console.log(`transfer tx ${landed.txHash} (ledger ${landed.ledger})`);
  return { ...landedMetrics(landed), cpu: transactionCpu(landed, simulation), rent: rentChanges(landed) };
}

function indent(s: string) {
  return s.split('\n').map((l) => `    ${l}`).join('\n');
}
