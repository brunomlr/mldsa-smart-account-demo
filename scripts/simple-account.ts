// End-to-end run of contracts/mldsa-simple-account on testnet, written with the
// Stellar JavaScript SDK and @noble/post-quantum only, so the docs page can quote it.
//
//   1. generate an ML-DSA-65 key and a Friendbot-funded fee payer
//   2. upload the Wasm (if needed) and deploy the account with the public key
//   3. send XLM to the account through the native asset contract
//   4. send XLM from the account, authorized by an ML-DSA-65 signature
//   5. try again with one flipped bit and show the simulation error
//
// Writes deployments/simple-account-testnet.json for the docs page.
// Run: npm run simple-account   (after npm run build:contracts)
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import {
  Address, Asset, BASE_FEE, Contract, Keypair, Networks, Operation, TransactionBuilder,
  authorizeEntry, nativeToScVal, rpc, xdr,
} from '@stellar/stellar-sdk';
import { ROOT } from './paths.ts';

const WASM_PATH = join(ROOT, 'contracts/mldsa-simple-account/target/wasm32v1-none/release/mldsa_simple_account.wasm');
const OUT = join(ROOT, 'deployments/simple-account-testnet.json');

const server = new rpc.Server('https://soroban-testnet.stellar.org');
const passphrase = Networks.TESTNET;
if ((await server.getNetwork()).passphrase !== passphrase) throw new Error('RPC is not on testnet');

// --- helpers --------------------------------------------------------------

async function submit(source: Keypair, op: xdr.Operation) {
  const account = await server.getAccount(source.publicKey());
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: passphrase })
    .addOperation(op).setTimeout(60).build();
  const prepared = await server.prepareTransaction(tx);
  prepared.sign(source);
  return send(prepared);
}

async function send(tx: Parameters<rpc.Server['sendTransaction']>[0]) {
  const sent = await server.sendTransaction(tx);
  if (sent.status !== 'PENDING') throw new Error(`send ${sent.status}`);
  const res = await server.pollTransaction(sent.hash, { attempts: 30, sleepStrategy: () => 1000 });
  if (res.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error(`tx ${sent.hash} ${res.status}`);
  return res;
}

const xlm = Asset.native().contractId(passphrase);
const transfer = (from: string, to: string, stroops: bigint) =>
  new Contract(xlm).call('transfer', new Address(from).toScVal(), new Address(to).toScVal(),
    nativeToScVal(stroops, { type: 'i128' }));

// --- 1. keys --------------------------------------------------------------

// A throwaway key: the script never saves it, so the XLM left in the account
// after the run (about 90) cannot be moved again. Store the secret key, or the
// 32-byte seed, if you want to keep using the account.
const mldsa = ml_dsa65.keygen(crypto.getRandomValues(new Uint8Array(32)));
const feePayer = Keypair.random();
await server.requestAirdrop(feePayer.publicKey(), 'https://friendbot.stellar.org');
console.log(`fee payer ${feePayer.publicKey()}`);

// --- 2. upload and deploy ---------------------------------------------------

const wasm = readFileSync(WASM_PATH);
const upload = await submit(feePayer, Operation.uploadContractWasm({ wasm }));
const wasmHash = createHash('sha256').update(wasm).digest(); // the program's ledger key
const deploy = await submit(feePayer, Operation.createCustomContract({
  address: new Address(feePayer.publicKey()),
  wasmHash,
  constructorArgs: [xdr.ScVal.scvBytes(mldsa.publicKey)],
}));
const account = Address.fromScVal(deploy.returnValue!).toString();
console.log(`account ${account} (deploy ${deploy.txHash})`);

// --- 3. fund the account ----------------------------------------------------

const fund = await submit(feePayer, transfer(feePayer.publicKey(), account, 100_0000000n));
console.log(`funded with 100 XLM (${fund.txHash})`);

// --- 4. transfer from the account, signed with ML-DSA-65 ----------------------

async function transferFromAccount(tamper: boolean) {
  const op = transfer(account, feePayer.publicKey(), 10_0000000n);
  // build() bumps the source's sequence number, so load the account for each build.
  const build = async (o: xdr.Operation) =>
    new TransactionBuilder(await server.getAccount(feePayer.publicKey()), { fee: BASE_FEE, networkPassphrase: passphrase })
      .addOperation(o).setTimeout(60).build();

  // Simulation returns the authorization entry the account must sign.
  const unsigned = await build(op);
  const sim = await server.simulateTransaction(unsigned);
  if (!rpc.Api.isSimulationSuccess(sim)) throw new Error(sim.error);
  const [entry] = sim.result!.auth;

  // Sign the entry's signature payload with ML-DSA-65. The signature (3,309 bytes)
  // becomes the entry's signature value, which __check_auth receives.
  // `payload` is sha256 of the entry's HashIdPreimage, the same 32 bytes the host
  // passes to __check_auth as signature_payload. `preimage` holds the invocation
  // being authorized; a wallet should show it to the user before signing.
  const signed = await authorizeEntry(entry, async (_preimage, payload) => {
    const signature = ml_dsa65.sign(payload, mldsa.secretKey);
    if (tamper) signature[100] ^= 0x01;
    return { signatureScVal: xdr.ScVal.scvBytes(signature) };
  }, sim.latestLedger + 60, passphrase);

  // Simulate again with the signed entry. The first simulation does not run
  // __check_auth and assumes a small signature, so its resource estimate is too
  // low for this account; this one runs __check_auth and measures the real cost.
  const withAuth = await build(Operation.invokeHostFunction({
    func: (unsigned.operations[0] as Operation.InvokeHostFunction).func,
    auth: [signed],
  }));
  const sim2 = await server.simulateTransaction(withAuth);
  if (!rpc.Api.isSimulationSuccess(sim2)) throw new Error(sim2.error);
  const tx = rpc.assembleTransaction(withAuth, sim2).build();
  tx.sign(feePayer);
  return send(tx);
}

const ok = await transferFromAccount(false);
const envelopeBytes = ok.envelopeXdr.toXDR().length;
console.log(`sent 10 XLM from the account (${ok.txHash}), envelope ${envelopeBytes} bytes, fee ${ok.resultXdr.feeCharged} stroops`);

// --- 5. a tampered signature is rejected ------------------------------------

let forgeError = '';
try {
  await transferFromAccount(true);
  throw new Error('tampered signature was accepted');
} catch (err) {
  forgeError = String((err as Error).message).split('\n')[0];
  if (forgeError.includes('accepted')) throw err;
  console.log(`tampered signature rejected: ${forgeError}`);
}

// --- output ----------------------------------------------------------------

writeFileSync(OUT, `${JSON.stringify({
  network: 'testnet',
  wasmHash: Buffer.from(wasmHash).toString('hex'),
  account,
  feePayer: feePayer.publicKey(),
  transactions: { upload: upload.txHash, deploy: deploy.txHash, fund: fund.txHash, transfer: ok.txHash },
  transfer: { envelopeBytes, feeCharged: ok.resultXdr.feeCharged.toString() },
  forgeError,
  updatedAt: new Date().toISOString(),
}, null, 2)}\n`);
console.log(`wrote ${OUT}`);
