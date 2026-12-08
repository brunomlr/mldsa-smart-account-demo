// Uploads the three Wasm programs to testnet and deploys the two shared
// verifier contracts. Rerunnable: programs already on the ledger are not
// uploaded again, and verifiers recorded in deployments/testnet.json are kept
// while they still exist on the ledger with the expected program. After a
// testnet reset it redeploys everything.
//
// Run: npm run deploy   (after npm run build:contracts)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { Keypair, rpc } from '@stellar/stellar-sdk';
import {
  NETWORK_PASSPHRASE, RPC_URL, assertTestnet, deployContract, deriveKeys, fundWithFriendbot,
  generatePhrase, testnetServer, uploadWasm,
} from '../packages/core/src/index.ts';
import { DEPLOYMENTS, SECRETS_DIR, WASM } from './paths.ts';

type Program = keyof typeof WASM;

const server = testnetServer();
console.log(`testnet protocol ${await assertTestnet(server)}`);

const deployer = await loadDeployer();
console.log(`deployer ${deployer.publicKey()}`);

const previous = existsSync(DEPLOYMENTS) ? JSON.parse(readFileSync(DEPLOYMENTS, 'utf8')) : null;

const wasmHashes = {} as Record<Program, string>;
for (const program of Object.keys(WASM) as Program[]) {
  const wasm = new Uint8Array(readFileSync(WASM[program]));
  const hash = bytesToHex(sha256(wasm));
  if (await wasmOnLedger(server, hash)) {
    console.log(`${program}: wasm ${hash} already on ledger`);
  } else {
    const { landed } = await uploadWasm(server, deployer, wasm);
    console.log(`${program}: uploaded wasm ${hash} (${wasm.length} bytes) in ledger ${landed.ledger}`);
  }
  wasmHashes[program] = hash;
}

const contracts = {
  mldsaVerifier: await ensureVerifier('mldsaVerifier'),
  ed25519Verifier: await ensureVerifier('ed25519Verifier'),
};

const out = {
  network: 'testnet',
  networkPassphrase: NETWORK_PASSPHRASE,
  rpcUrl: RPC_URL,
  openzeppelin: 'stellar-contracts v0.9.0-rc.1, examples/multisig-smart-account (unmodified)',
  wasmHashes,
  contracts,
  updatedAt: new Date().toISOString(),
};
mkdirSync(dirname(DEPLOYMENTS), { recursive: true });
writeFileSync(DEPLOYMENTS, `${JSON.stringify(out, null, 2)}\n`);
console.log(`wrote ${DEPLOYMENTS}`);
console.log(JSON.stringify(out, null, 2));

async function ensureVerifier(program: 'mldsaVerifier' | 'ed25519Verifier'): Promise<string> {
  const existing: string | undefined = previous?.contracts?.[program];
  if (existing && (await instanceWasmHash(server, existing)) === wasmHashes[program]) {
    console.log(`${program}: keeping ${existing}`);
    return existing;
  }
  const { contractId, landed } = await deployContract(server, deployer, Buffer.from(wasmHashes[program], 'hex'));
  console.log(`${program}: deployed ${contractId} in ledger ${landed.ledger}`);
  return contractId;
}

async function wasmOnLedger(server: rpc.Server, hashHex: string): Promise<boolean> {
  try {
    await server.getContractWasmByHash(hashHex, 'hex');
    return true;
  } catch {
    return false;
  }
}

async function instanceWasmHash(server: rpc.Server, contractId: string): Promise<string | null> {
  try {
    const { executable } = await server.getContractInstance(contractId);
    return executable.type === 'contractExecutableWasm' ? bytesToHex(executable.wasmHash.toBytes()) : null;
  } catch {
    return null;
  }
}

/** The deployer is the fee payer of a phrase kept in .secrets/deployer.json. */
async function loadDeployer(): Promise<Keypair> {
  const file = join(SECRETS_DIR, 'deployer.json');
  let phrase: string;
  if (existsSync(file)) {
    phrase = JSON.parse(readFileSync(file, 'utf8')).phrase;
  } else {
    phrase = generatePhrase();
    mkdirSync(SECRETS_DIR, { recursive: true });
    writeFileSync(file, `${JSON.stringify({ note: 'testnet only', phrase }, null, 2)}\n`, { mode: 0o600 });
  }
  const { feePayer } = deriveKeys(phrase);
  try {
    await server.getAccount(feePayer.publicKey());
  } catch {
    console.log('funding deployer with Friendbot');
    await fundWithFriendbot(server, feePayer.publicKey());
  }
  return feePayer;
}
