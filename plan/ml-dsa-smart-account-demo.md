# ML-DSA smart account demo: plan

Status: approved 6 December 2026. Decisions in section 2 are settled. Build in progress, see section 9.

## 1. Goal

A single-page web demo on Stellar testnet that lets a visitor:

1. Create an ML-DSA-65 key and see its 24-word recovery phrase.
2. Deploy an OpenZeppelin smart account whose signer is that key.
3. Sign and send an XLM transfer from the account.
4. See, next to each step, what landed on chain and how it differs from an Ed25519 account today.

Layout: explanation on the left, live on-chain details on the right.

The secret is stored in the browser so the app can sign without prompts. This is acceptable only because the app is locked to testnet.

## 2. Decisions (settled 6 December 2026)

| # | Decision | Outcome | Decided by |
|---|---|---|---|
| D1 | Audience | Mostly developers | User |
| D2 | Signer setup in the main flow | ML-DSA only for the main flow. Hybrid as an optional last step (section 4, step 9). The page states that hybrid is the recommended setup. | Default accepted |
| D3 | ML-DSA verifier contract | Written in this repo, using the same wire format as Starseal, Perch and Nido | User |
| D4 | What "today" means on the right panel | The same OpenZeppelin account with an Ed25519 signer | User |
| D5 | How the phrase becomes the key | Labeled derivation from the phrase. The same phrase also yields the Ed25519 fee-payer key. The page states this is specific to the demo. | Default accepted |
| D6 | Where the demo runs | Local first. Cloudflare hosting later. The app must build to static files with no server component. | User |
| D7 | Frontend stack | Vite + React + TypeScript, no backend | User |
| D8 | OpenZeppelin version | v0.9.0-rc.1, unmodified | Default accepted |

### What a developer audience changes

- The left panel uses developer vocabulary: authorization entries, `__check_auth`, XDR, host functions.
- The right panel shows raw data alongside the visuals: decoded XDR as JSON, contract addresses, ledger keys, the exact contract calls.
- Each step offers "show the code": the few lines that performed it, taken from the shared library the app runs.
- The verifier contract's source is shown in the deploy step. It is short enough to read in full.

### Key derivation (D5), fixed so scripts and app agree

- Phrase: 24 words, BIP-39 English word list.
- Fee payer: Ed25519 key at the standard Stellar path `m/44'/148'/0'` (SEP-5).
- ML-DSA seed: HKDF-SHA256 over the 64-byte BIP-39 seed, empty salt, info string `stellar-mldsa-demo/ml-dsa-65/v1`, 32 bytes out.
- Baseline Ed25519 signer (D4): Ed25519 key at `m/44'/148'/1'`.

## 3. My view of the demo as proposed

### Keep

- The left/right split. It matches how the material divides: concept on one side, evidence on the other.
- Real testnet transactions instead of a simulation.
- Showing the recovery phrase. It answers "what does the key look like" directly.

### Add

| Addition | Why |
|---|---|
| A real baseline transaction (D4) | "How it differs from today" needs two real transactions. Sizes, fees and CPU should come from the network, not from numbers typed into the page. |
| The fee-payer account, made visible | Every transaction still needs a classic account signing the envelope with Ed25519. This is the main limitation and the demo can show it on the same transaction: 64 bytes of Ed25519 outside, about 5.3 KB of ML-DSA inside. |
| The signer entry read back from chain | Shows that the account stores a verifier address and a 32-byte fingerprint, and not the 1,952-byte key. |
| A byte-scale view of the transaction | The size difference is the most tangible fact. Draw it to scale. |
| "What is still not post-quantum" as the closing step | Prevents the demo from overselling. |
| Reset button and a permanent testnet banner | The secret lives in the browser in plain form. |

### Change or remove

| Item | Change |
|---|---|
| Importing an existing phrase | Do not offer it. People paste real phrases into demos. Generate only. |
| ML-DSA-only presented as the answer | Label it as the simplest setup. State that the recommended setup is hybrid. |
| Network choice | No network selector. Testnet is hardcoded so the stored secret can never sign for mainnet. |
| Passkeys | Leave out of this demo. The passkey-derived key design is untested with the OpenZeppelin account and would double the scope. |
| The phrase as a "standard" | The page must say the phrase-to-key derivation is specific to this demo. |

## 4. Walkthrough

Each step has a left panel (explanation) and a right panel (live data).

| Step | Visitor action | Left: explanation | Right: on chain |
|---|---|---|---|
| 1 | Reads the intro | What a quantum computer breaks, what ML-DSA is, what this demo does. Testnet only. | Empty state that names what will appear. |
| 2 | Clicks "Create keys" | The 24 words are the backup. They produce a 32-byte seed, which produces the keys. Why 24 words. | Nothing on chain yet. Shows key sizes to scale against Ed25519, and the 32-byte fingerprint of the public key. |
| 3 | Clicks "Fund fee payer" | Every transaction needs a classic account to pay fees. That account is Ed25519. | The G-account, its balance, explorer link. |
| 4 | Clicks "Deploy account" | What a smart account is. What a verifier is. The account stores a verifier address and a fingerprint. | The C-address, the deploy transaction, the signer entry read back from the ledger. |
| 5 | Clicks "Fund account" | The smart account holds its own balance. | Balance of the C-address. |
| 6 | Enters destination and amount, clicks "Sign and send" | The signing pipeline, one stage at a time: authorization request, 32-byte payload, account digest, ML-DSA signature, envelope signature. | Transaction anatomy to scale: Ed25519 envelope signature (64 bytes) and ML-DSA authorization (key 1,952 bytes + signature 3,309 bytes). Fee charged, size, CPU instructions, explorer link. |
| 7 | Clicks "Compare with today" | The app repeats the transfer from the same kind of account with an Ed25519 signer. | Side-by-side bars for size, fee and CPU, both taken from the two real transactions. |
| 8 | Reads the closing section | What is still Ed25519: the envelope, validators, asset issuers. Why hybrid is recommended. Timeline for classic accounts. | Optional (D2): add an Ed25519 signer live with `add_signer`, then show that a transfer now needs both signatures. |

## 5. Architecture

### Parts

| Part | What it is | Source |
|---|---|---|
| Smart account contract | OpenZeppelin multisig example account, unmodified | `examples/multisig-smart-account/account` at v0.9.0-rc.1 |
| Ed25519 verifier | OpenZeppelin example, unmodified. Used for the baseline and the optional hybrid step. | `examples/multisig-smart-account/ed25519-verifier` at v0.9.0-rc.1 |
| ML-DSA verifier | New small contract on soroban-sdk 30. Exposes `verify`, `canonicalize_key`, `batch_canonicalize_key`. Not upgradeable. | Written in this repo (D3) |
| Deploy script | Uploads the three programs and deploys the two verifiers once. Writes addresses and hashes to a config file the app reads. Rerun after a testnet reset. | Written in this repo |
| Web app | Browser-only. Creates keys, deploys one account instance per visitor, builds, signs and submits transactions, reads ledger state. | Written in this repo |

### Libraries (versions to pin at implementation)

| Library | Use | Checked |
|---|---|---|
| `@stellar/stellar-sdk` | Transactions, XDR, RPC, authorization entries | Must be a release that supports Protocol 30. Not yet checked. |
| `@noble/post-quantum` | `ml_dsa65.keygen(seed)` with a 32-byte seed, `sign(msg, secretKey, { context })` | API confirmed in current docs. Hedged signing is the default. |
| `@scure/bip39` | 24-word phrase generation | Not yet checked. |
| soroban-sdk 30.0.0 | `env.crypto().ml_dsa_65_verify` in the verifier | Released 24 Nov 2026. |

### ML-DSA verifier format

Same as Starseal, Perch, Nido and the prototype in OpenZeppelin issue #1014:

- Key stored on the account: SHA-256 of the public key (32 bytes).
- Signature data: XDR of `{ public_key, signature }`.
- ML-DSA context string: `nido-mldsa-v1`.
- Parameter set: ML-DSA-65.

The verifier hashes the supplied public key, compares it with the stored fingerprint, then calls the host function.

### Key handling

- A 24-word phrase is generated in the browser.
- From the phrase (D5): the Ed25519 fee-payer key through the existing Stellar derivation (SEP-5), and the ML-DSA seed through a labeled derivation step.
- Stored in browser storage in plain form. Wiped by the reset button.
- No import, no export beyond showing the words.

### Signing flow for the transfer

1. Build a transaction that calls the XLM contract's `transfer` from the smart account, with the fee payer as source.
2. Simulate it to obtain the authorization entry for the smart account.
3. Set the expiry ledger and compute the 32-byte signature payload the network will pass to the account.
4. Compute the account digest: SHA-256 of the XDR of `{ account, signature_payload, context_rule_ids }`.
5. Sign the digest with ML-DSA-65 using the context string.
6. Attach the result as `{ signers: { External(verifier, fingerprint): signature data }, context_rule_ids }`.
7. Simulate again with the signed entry to get final resources.
8. The fee payer signs the envelope with Ed25519. Submit and poll.

Steps 3 to 6 are encoding-sensitive. They are the reason for the spike in phase 0.

### Right-panel data

All values come from the network at run time. Nothing is hardcoded.

| Value | Source |
|---|---|
| Signer entry, rule, verifier address | Read call on the account (`get_context_rule`) |
| Balances | Read call on the XLM contract |
| Fee charged, envelope size | Transaction result from RPC |
| CPU instructions | Simulation result. The landed-transaction figure may need diagnostic data from the RPC. To confirm in the spike. |
| Byte breakdown of the transaction | Decoded from the transaction's own XDR |

## 6. Phases

| Phase | Deliverable | Exit condition |
|---|---|---|
| 0. Spike | A command-line script, no UI: ML-DSA verifier, deployment, one signed transfer on testnet | A transaction hash on testnet. A negative test with a tampered signature that fails. This gates everything else. |
| 1. Contracts | Verifier finalised with tests: valid signature, wrong key, wrong lengths, tampered signature, wrong context. Deploy script. | Tests pass. Script deploys from scratch. |
| 2. App shell | Layout, step navigation, key creation, phrase display, storage, reset | Keys survive a reload. Reset clears everything. |
| 3. Deploy and fund | Friendbot funding, account deployment, signer entry read-back | Steps 3 to 5 of the walkthrough work on testnet. |
| 4. Transfer | Signing pipeline view, submission, transaction anatomy | Step 6 works and the right panel shows real values. |
| 5. Comparison and forgery | Baseline account and transfer, side-by-side view, forged-signature attempt | Steps 7 and 8 work. |
| 6. Finish | Copy review for the chosen audience, phone layout, error states, hosting if chosen (D6) | Walkthrough completes from a clean browser. |
| 7. Optional | Hybrid step with `add_signer` (D2) | A transfer needs both signatures. |

Per the model budget rule, phase 0 runs on Opus. It moves to Fable only if the encoding in the signing flow turns out to be protocol-subtle.

## 7. Risks and unknowns

| Risk | Detail | Handling |
|---|---|---|
| Signing encoding mismatch | The digest and payload formats must match the account byte for byte | Phase 0 spike |
| Evidence base | The only reported ML-DSA run with an OpenZeppelin account is a third-party comment on issue #1014, using v0.9.0-rc.1 | Phase 0 reproduces it |
| Testnet resets | Deployed contracts disappear | Deploy script is rerunnable; app reads addresses from config |
| RPC and Friendbot limits | Public endpoints rate-limit | Decide endpoint with D6 |
| SDK support for Protocol 30 | The JavaScript SDK must decode Protocol 30 data | Check and pin in phase 0 |
| CPU figure for landed transactions | May not be available from a public RPC | Fall back to the simulation figure and label it |
| Unaudited verifier | Ours would be new code | Testnet only; stated on the page |
| Secret in browser storage | Readable by anything running on the page's origin | Testnet hardcoded; no import; reset button; banner |
| Demo-specific key derivation | Not a standard; could be copied | Stated on the page and in the code |

## 8. Repository layout

| Path | Contents |
|---|---|
| `contracts/mldsa-verifier/` | The ML-DSA verifier contract and its tests |
| `vendor/` | OpenZeppelin stellar-contracts checked out at v0.9.0-rc.1. Not committed. |
| `packages/core/` | Shared TypeScript library: key derivation, signing, deployment, transaction building, ledger reads. Used by both the scripts and the app. |
| `scripts/` | Deploy script and the end-to-end spike |
| `deployments/testnet.json` | Program hashes and verifier addresses written by the deploy script |
| `app/` | The web app |
| `plan/` | This file |

## 9. How it gets built

- An Opus agent builds each phase from this plan.
- Fable reviews each phase, tests it and polishes it, then sends the next round of work.
- Phases 0 and 1 are built first. The app starts only after a transfer has landed on testnet.
- Nothing is committed or pushed unless the user asks.

Rules given to the builder:

- Testnet only. The testnet passphrase is hardcoded.
- No mock or hardcoded data in place of real results.
- No swapped libraries or simplified scope without reporting back first.
- If a step is blocked, stop and report it.
- Test keys stay in an uncommitted local file and never appear in reports.
- No global toolchain upgrades.

### Progress

| Date | Phase | Result |
|---|---|---|
| 6 Dec 2026 | 0 and 1 | Done and reviewed. An unmodified OpenZeppelin v0.9.0-rc.1 account made an XLM transfer on testnet authorized only by ML-DSA-65 (tx `662642e5…db8a`, 6,708 envelope bytes, 4,682,229 CPU instructions). A forged signature was rejected. The Ed25519 baseline landed (1,440 bytes, 2,371,282 instructions). Verifier tests 11/11, library tests 4/4. |

| 6 Dec 2026 | 2 to 7 | Built and reviewed. All nine steps work on testnet from a clean browser, including reload-resume, the forged signature, the Ed25519 baseline and the live hybrid upgrade with `add_signer`. Verified by the builder twice and by the reviewer once on the production build. Tests: verifier 11/11, library 7/7, app 7/7. |
| 8 Dec 2026 | — | Removed the "Try to forge" step. The demo now has eight steps; the hybrid step is step 8. `tamperedSigner` stays in the library for `scripts/spike.ts`. |

Settled during phases 2 to 7:

- Rent: confirmed. The first transfer from a new account extends the account's `SignerData` and `ContextRuleData` entries to 30 days and paid 375,253 stroops for it. A second transfer paid 1,316. Rent is the same for both signer types. The comparison uses the fee without rent and shows the split.
- The stellar-cli download is now checked against pinned SHA-256 values for macOS and Linux. Other platforms are refused.
- Charts use one hue per scheme on every step: blue for ML-DSA, orange for Ed25519. Green and red appear only on the status chips.

Open items:

- Cloudflare hosting (D6) is not set up.
- The JavaScript bundle is 958 KB (239 KB gzipped) and is not split.
- The browser walkthrough is not a committed automated test.
- Only Chromium was tested.
- Nothing is committed.

Findings from the review of phases 0 and 1:

- soroban-sdk 30 will not build without stellar-cli 30. The build script downloads the official 30.0.1 binary into `.tools/` inside the project. The global 28.1.0 CLI is untouched. The download needs a pinned checksum.
- The first transfer from a new account paid 375,081 stroops of rent, identical for ML-DSA and Ed25519. The likely cause is the account extending the lifetime of its own storage on first use. The comparison step must show the fee split and must not present rent as a cost of ML-DSA.
- The library signs with one signer per account. The optional hybrid step needs two.

## 10. Out of scope

- Mainnet
- Passkeys and passkey-derived ML-DSA keys
- Hardware wallets, secure enclave storage
- Importing existing phrases or accounts
- Multiple accounts per visitor
- ML-DSA-44 and ML-DSA-87
- Threshold policies and multi-party setups
