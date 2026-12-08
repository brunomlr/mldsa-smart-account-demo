// Builds the three Wasm programs the demo deploys:
//   - our ML-DSA-65 verifier (soroban-sdk 30)
//   - OpenZeppelin's multisig smart account example, unmodified (soroban-sdk 28)
//   - OpenZeppelin's Ed25519 verifier example, unmodified (soroban-sdk 28)
//
// soroban-sdk 30 refuses to build without stellar-cli 30+, so this script
// downloads stellar-cli 30.0.1 into .tools/ (project-local, gitignored) instead
// of relying on a globally installed CLI. The archive and the binary are checked
// against pinned SHA-256 values before use.
//
// Run: npm run build:contracts
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { arch, platform } from 'node:os';
import { join } from 'node:path';
import { ROOT, WASM } from './paths.ts';

const CLI_VERSION = '30.0.1';
const OZ_TAG = 'v0.9.0-rc.1';
const OZ_COMMIT = '1f88887cacd8b4788226db406dbee32527293858';
const OZ_DIR = join(ROOT, 'vendor/stellar-contracts');

const run = (cmd: string, args: string[], cwd = ROOT) => execFileSync(cmd, args, { cwd, stdio: 'inherit' });

// SHA-256 of each official stellar-cli 30.0.1 release archive and of the
// `stellar` binary inside it. Each archive hash was computed from the download
// and matched three sources on 6 Dec 2026: the `digest` GitHub publishes for
// the release asset, and the SLSA provenance attestation
// (`gh attestation verify <archive> --repo stellar/stellar-cli`, signed by
// .github/workflows/binaries.yml at refs/tags/v30.0.1).
// Platforms not listed here were not verified, so the script refuses them.
const CLI_PINS: Record<string, { target: string; archive: string; binary: string }> = {
  'darwin-arm64': {
    target: 'aarch64-apple-darwin',
    archive: '53e126c7be4ec096809a44cececdc7dee5131f261f3c8b85bdafb98053556d55',
    binary: 'f13fb2ead21d77ebcb9443f456f2e3815f00153023296a9f31877d24fb4b3120',
  },
  'darwin-x64': {
    target: 'x86_64-apple-darwin',
    archive: '46a11bfaa1dce67f75f024594aaea04ee69c50407ea5663891e52fa107568acf',
    binary: 'c18ac76d41e81ed3291a45998b56125c10462d873f1bb75c10251ef6e0a8a2cc',
  },
  'linux-arm64': {
    target: 'aarch64-unknown-linux-gnu',
    archive: '145785bb4bfd9711a7af1b4cf13a38ae31034421401a5fed061be35baf01373a',
    binary: '27487d36fdba5cf533f73bcdf479d12f28cab85bca8c4a8190abacf5f40a8835',
  },
  'linux-x64': {
    target: 'x86_64-unknown-linux-gnu',
    archive: '48c70074020e09af0a3ebbd2bf62d53c9aec47935e49a112d3cd90fb4e37658f',
    binary: 'd161f7cacee3c45df32b030e5af40158974cc346d277398e0d48bfa1f5ac367c',
  },
};

const sha256Hex = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

async function ensureCli(): Promise<string> {
  const key = `${platform()}-${arch()}`;
  const pin = CLI_PINS[key];
  if (!pin) {
    throw new Error(
      `no verified stellar-cli ${CLI_VERSION} checksum for ${key}. Refusing to download an unverified binary. ` +
        `Add its SHA-256 to CLI_PINS in scripts/build-contracts.ts after checking it against the release ` +
        `(gh attestation verify <archive> --repo stellar/stellar-cli).`,
    );
  }
  const dir = join(ROOT, `.tools/stellar-cli-${CLI_VERSION}`);
  const bin = join(dir, 'stellar');
  if (existsSync(bin)) {
    const got = sha256Hex(readFileSync(bin));
    if (got !== pin.binary) {
      throw new Error(`${bin} has SHA-256 ${got}, expected ${pin.binary}. Delete .tools/ and rerun.`);
    }
    return bin;
  }
  const url = `https://github.com/stellar/stellar-cli/releases/download/v${CLI_VERSION}/stellar-cli-${CLI_VERSION}-${pin.target}.tar.gz`;
  console.log(`downloading ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download failed: ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const got = sha256Hex(bytes);
  if (got !== pin.archive) {
    throw new Error(`checksum mismatch for ${url}: got ${got}, expected ${pin.archive}. Not extracting.`);
  }
  console.log(`archive SHA-256 ${got} matches the pinned value`);
  mkdirSync(dir, { recursive: true });
  const archive = join(dir, 'cli.tar.gz');
  writeFileSync(archive, bytes);
  run('tar', ['-xzf', archive, '-C', dir]);
  run('rm', [archive]);
  const binHash = sha256Hex(readFileSync(bin));
  if (binHash !== pin.binary) {
    run('rm', ['-rf', dir]);
    throw new Error(`extracted binary has SHA-256 ${binHash}, expected ${pin.binary}. Removed ${dir}.`);
  }
  return bin;
}

function ensureOpenZeppelin() {
  if (!existsSync(OZ_DIR)) {
    run('git', ['clone', '--depth', '1', '--branch', OZ_TAG,
      'https://github.com/OpenZeppelin/stellar-contracts.git', OZ_DIR]);
  }
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: OZ_DIR }).toString().trim();
  if (head !== OZ_COMMIT) throw new Error(`vendor/stellar-contracts is at ${head}, expected ${OZ_TAG} (${OZ_COMMIT})`);
  const dirty = execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: OZ_DIR }).toString();
  if (dirty) throw new Error('vendor/stellar-contracts has local modifications; the demo uses it unmodified');
}

const cli = await ensureCli();
run(cli, ['--version']);
ensureOpenZeppelin();

run(cli, ['contract', 'build', '--locked'], join(ROOT, 'contracts/mldsa-verifier'));
// The minimal account for the docs page (deployed by npm run simple-account, not by npm run deploy).
run(cli, ['contract', 'build', '--locked'], join(ROOT, 'contracts/mldsa-simple-account'));
for (const pkg of ['multisig-account-example', 'multisig-ed25519-verifier-example']) {
  run(cli, ['contract', 'build', '--locked', '--package', pkg], OZ_DIR);
}

for (const [name, path] of Object.entries(WASM)) {
  if (!existsSync(path)) throw new Error(`missing ${name} wasm at ${path}`);
  console.log(`${name}: ${path}`);
}
