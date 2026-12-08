# ML-DSA smart account demo (Stellar testnet)

An unmodified OpenZeppelin smart account (`stellar-contracts` v0.9.0-rc.1) controlled by an
ML-DSA-65 signer, through a small verifier contract that uses the Protocol 30 host function
`ml_dsa_65_verify`. Testnet only. The plan is in `plan/ml-dsa-smart-account-demo.md`.

| Path | Contents |
|---|---|
| `contracts/mldsa-verifier/` | ML-DSA-65 verifier contract (soroban-sdk 30.0.0) and its unit tests |
| `contracts/mldsa_account/` | Minimal account contract with one ML-DSA-65 key (the docs-page example) and its unit tests |
| `docs/mldsa-account.mdx` | Draft stellar-docs example page for `mldsa_account`, rendered by the app at `/docs`. `npm run test:app` fails if its code blocks drift from the contract |
| `vendor/stellar-contracts/` | OpenZeppelin checkout at v0.9.0-rc.1, unmodified (gitignored, created by the build) |
| `packages/core/` | TypeScript library for Node and browsers: keys, signing, deployment, transfers, ledger reads |
| `scripts/` | Contract build, testnet deploy, end-to-end spike, test-vector generator |
| `deployments/testnet.json` | Program hashes and verifier addresses written by the deploy script |
| `app/` | The web demo (Vite + React), static build, calls `packages/core` for everything on chain |

## Requirements

- Node 22.18 or later (runs the TypeScript files directly)
- Rust with the `wasm32v1-none` target (`rustup target add wasm32v1-none`)
- git

soroban-sdk 30 only builds under stellar-cli 30 or later. `npm run build:contracts` downloads
stellar-cli 30.0.1 into `.tools/` (project-local, gitignored). Nothing is installed globally.
The archive and the extracted binary are checked against SHA-256 values pinned in
`scripts/build-contracts.ts` (macOS and Linux, arm64 and x64). Other platforms are refused.

## Commands

```sh
npm install
npm run build:contracts   # clones OpenZeppelin v0.9.0-rc.1 into vendor/, builds the three Wasm programs
npm run test:contracts    # verifier unit tests
npm run test:core         # core library tests (SEP-5 vectors, key sizes, signing)
npm run typecheck
npm run deploy            # uploads the programs, deploys the two verifiers, writes deployments/testnet.json
npm run spike             # end-to-end run on testnet
npm run hybrid            # hybrid rule, and add_signer on an existing ML-DSA account (testnet)
npm run test:simple-account  # unit tests of the minimal ML-DSA account
npm run simple-account    # deploys the minimal account and sends XLM from it (testnet), writes deployments/simple-account-testnet.json

npm run test:app          # app unit tests (byte-anatomy decoder, source excerpts)
npm run dev:app           # web demo on http://localhost:5173 (draft docs page at /docs.html)
npm run build:app         # static build in app/dist (no server code, no secrets)
npm run preview:app       # serves app/dist on http://localhost:4173
```

The app reads `deployments/testnet.json` at build time. After a testnet reset, run
`npm run deploy` and rebuild; the page detects missing contracts and says so.

`npm run deploy` is rerunnable. It skips programs already on the ledger and keeps verifiers
that still exist with the expected program, so after a testnet reset it simply redeploys.
Its fee-paying key is a phrase kept in `.secrets/deployer.json` (gitignored), funded by Friendbot.

`npm run vectors` regenerates `contracts/mldsa-verifier/src/test_vectors.rs` from the
TypeScript signer. Only needed if the signing code changes.

## What the spike does

1. Generates a 24-word phrase and derives the fee payer (`m/44'/148'/0'`), the ML-DSA-65 key
   (HKDF-SHA256 over the BIP-39 seed, info `stellar-mldsa-demo/ml-dsa-65/v1`) and an Ed25519
   signer (`m/44'/148'/1'`). The phrase is printed and saved under `.secrets/`.
2. Funds the fee payer with Friendbot.
3. Deploys an account whose only signer is `External(mldsa_verifier, sha256(public_key))`.
4. Reads the rule back with `get_context_rule(0)`.
5. Funds the account with XLM through the native asset contract.
6. Transfers XLM from the account, authorized by an ML-DSA-65 signature. The digest is checked
   against the account's own `auth_digest` before signing.
7. Flips one byte of the signature and shows the simulation error.
8. Repeats with a second account whose only signer is `External(ed25519_verifier, ed25519_key)`.
9. Makes a second transfer from each account.
10. Prints fee split (inclusion, non-refundable, refundable, rent), envelope size and CPU
    instructions of all four transfers, and the ledger entries whose TTL each one extended.

## Rent

The first transfer from a new account pays about 375,000 stroops of rent, the same for ML-DSA
and Ed25519. The OpenZeppelin account extends its `SignerData` and `ContextRuleData` entries to
30 days whenever less than 29 days remain, and a new account starts at the network minimum. Later
transfers within the next day pay rent only for the new nonce entry (1,316 stroops in the spike).

## Verifier wire format

Shared with Starseal, Perch and Nido: `key_data = sha256(public_key)`; `sig_data` is the XDR of
`{ public_key: Bytes, signature: Bytes }`; pure ML-DSA-65 with context string `nido-mldsa-v1`.
The key derivation from the phrase is specific to this demo and is not a standard.
