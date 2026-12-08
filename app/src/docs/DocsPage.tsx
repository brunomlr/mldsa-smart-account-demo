import type { ReactNode } from 'react';
import contractSource from '../../../contracts/mldsa-simple-account/src/lib.rs?raw';
import testSource from '../../../contracts/mldsa-simple-account/src/test.rs?raw';
import cargoSource from '../../../contracts/mldsa-simple-account/Cargo.toml?raw';
import scriptSource from '../../../scripts/simple-account.ts?raw';
import run from '../../../deployments/simple-account-testnet.json';
import { rustTest, scriptSection, withoutTestModules } from './sections.ts';

const EXPERT = 'https://stellar.expert/explorer/testnet';
const SEP = (n: string) => `https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-${n}.md`;
const CAP_87 = 'https://github.com/stellar/stellar-protocol/blob/master/core/cap-0087.md';
const SIMPLE_ACCOUNT = 'https://github.com/stellar/soroban-examples/tree/main/simple_account';

const TOC = [
  ['overview', 'Overview'],
  ['run', 'Run the example'],
  ['flow', 'How the account authorizes a call'],
  ['code', 'Code'],
  ['sizes', 'Key and signature sizes'],
  ['tests', 'Tests'],
  ['client', 'Sign from a client'],
  ['testnet', 'On testnet'],
  ['standards', 'Use with Stellar standards'],
  ['next', 'Next steps'],
] as const;

function Code({ file, children }: { file?: string; children: string }) {
  return (
    <figure className="d-code">
      {file && <figcaption className="mono">{file}</figcaption>}
      <pre><code>{children}</code></pre>
    </figure>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}><a href={`#${id}`}>{title}</a></h2>
      {children}
    </section>
  );
}

const short = (s: string) => `${s.slice(0, 6)}…${s.slice(-6)}`;
const stroops = (n: string) => Number(n).toLocaleString('en-US');

export function DocsPage() {
  return (
    <>
      <div className="banner" role="note">
        <span><strong>Draft docs page.</strong> Proposed for the Stellar developer docs and soroban-examples. Testnet only.</span>
        <a className="d-back" href="./">Open the interactive demo</a>
      </div>
      <div className="d-layout">
        <nav className="d-toc" aria-label="On this page">
          <p className="d-toc-title mono">On this page</p>
          <ol>{TOC.map(([id, t]) => <li key={id}><a href={`#${id}`}>{t}</a></li>)}</ol>
        </nav>
        <main className="d-main">
          <p className="eyebrow">Example contracts · Accounts</p>
          <h1>ML-DSA account</h1>
          <p className="lede">
            An account contract whose only signer is one ML-DSA-65 key. It follows
            the <a href={SIMPLE_ACCOUNT}>simple account</a> example: the constructor stores a public key,
            and <code>__check_auth</code> accepts a call only when it carries a valid signature of the
            signature payload by that key.
          </p>

          <Section id="overview" title="Overview">
            <p>
              ML-DSA (FIPS 204) signatures are verified on chain with the <code>ml_dsa_65_verify</code> host
              function, added in Protocol 30 by <a href={CAP_87}>CAP-0087</a>. The contract is about 60 lines
              of Rust and compiles to a 4 KB Wasm program.
            </p>
            <ul>
              <li>The account is a contract address (<code>C…</code>). It holds balances and authorizes calls like any other Stellar address.</li>
              <li>The ML-DSA key never signs the transaction envelope. It signs the account's authorization entry; a separate Stellar account (<code>G…</code>) is the transaction source and pays the fee.</li>
              <li>The account has no admin, no key rotation and no upgrade function. Those are left out to keep the example short.</li>
            </ul>
          </Section>

          <Section id="run" title="Run the example">
            <p>Requirements: Rust with the <code>wasm32v1-none</code> target, stellar-cli 30 or later (soroban-sdk 30 does not build with older versions), and Node 22.18 or later for the client script.</p>
            <Code file="shell">{`# Unit tests (soroban-sdk testutils, no network)
cargo test --manifest-path contracts/mldsa-simple-account/Cargo.toml

# Build the Wasm program
cd contracts/mldsa-simple-account
stellar contract build
# -> target/wasm32v1-none/release/mldsa_simple_account.wasm

# Deploy on testnet, fund the account, send XLM from it with an ML-DSA signature
cd ../..
npm install
npm run simple-account`}</Code>
          </Section>

          <Section id="flow" title="How the account authorizes a call">
            <ol className="d-steps">
              <li>A contract calls <code>require_auth()</code> on the account's address. In this example that is the native asset contract executing <code>transfer(from = account, …)</code>.</li>
              <li>The host computes the <strong>signature payload</strong>: SHA-256 of the XDR <code>HashIdPreimage::SorobanAuthorization</code>, which covers the network ID, a nonce, the expiration ledger and the full invocation tree being authorized.</li>
              <li>The host calls the account's <code>__check_auth(signature_payload, signature, auth_contexts)</code>. <code>signature</code> is whatever value the client put in the authorization entry; here, 3,309 bytes.</li>
              <li>The account loads its public key and calls <code>ml_dsa_65_verify</code>. A signature that does not verify traps, and the whole transaction fails.</li>
            </ol>
            <p>Because the payload includes the network ID, nonce and expiration ledger, a signature cannot be replayed on another network, reused for another call, or submitted after it expires.</p>
          </Section>

          <Section id="code" title="Code">
            <Code file="contracts/mldsa-simple-account/src/lib.rs">{withoutTestModules(contractSource)}</Code>
            <h3>What to notice</h3>
            <dl className="d-dl">
              <dt><code>type Signature = BytesN&lt;3309&gt;</code></dt>
              <dd>The account defines its own signature type. The host decodes the entry's signature value into it before <code>__check_auth</code> runs, so a value of any other length is rejected before verification.</dd>
              <dt><code>BytesN&lt;1952&gt;</code> in instance storage</dt>
              <dd>The full public key is stored with the contract instance. Instance storage shares the instance's TTL, so the key lives as long as the account does.</dd>
              <dt>Empty context string</dt>
              <dd>FIPS 204 lets a signer bind a context string (0–255 bytes) into the signature. The account verifies with an empty context, which is the default in ML-DSA libraries. A signer that sets a context produces signatures this account rejects. If you choose a context, use the same bytes in the contract and the client.</dd>
              <dt><code>_auth_contexts</code> is unused</dt>
              <dd>The account allows any call its key signs. To restrict it, for example to spending limits or allowed contracts, inspect each <code>Context</code> here, as the <a href="https://github.com/stellar/soroban-examples/tree/main/account">account</a> example does.</dd>
            </dl>
            <Code file="contracts/mldsa-simple-account/Cargo.toml">{cargoSource.split('\n[profile.release]')[0].trim()}</Code>
          </Section>

          <Section id="sizes" title="Key and signature sizes">
            <p>Protocol 30 has host functions for all three ML-DSA parameter sets. The example uses ML-DSA-65; switching sets changes the two byte lengths and the host function.</p>
            <div className="d-table-wrap">
              <table className="d-table">
                <thead><tr><th>Scheme</th><th>Host function</th><th className="num">Public key</th><th className="num">Signature</th></tr></thead>
                <tbody>
                  <tr><td>ML-DSA-44</td><td><code>ml_dsa_44_verify</code></td><td className="num">1,312 B</td><td className="num">2,420 B</td></tr>
                  <tr className="d-hl"><td>ML-DSA-65</td><td><code>ml_dsa_65_verify</code></td><td className="num">1,952 B</td><td className="num">3,309 B</td></tr>
                  <tr><td>ML-DSA-87</td><td><code>ml_dsa_87_verify</code></td><td className="num">2,592 B</td><td className="num">4,627 B</td></tr>
                  <tr><td>Ed25519 (simple account)</td><td><code>ed25519_verify</code></td><td className="num">32 B</td><td className="num">64 B</td></tr>
                </tbody>
              </table>
            </div>
            <p>The signature travels in the transaction's authorization entry, so it counts toward the transaction size and its fee.</p>
          </Section>

          <Section id="tests" title="Tests">
            <p>
              The tests call <code>__check_auth</code> directly with <code>env.try_invoke_contract_check_auth</code>.
              The signatures in <code>test_vectors.rs</code> are made by <code>@noble/post-quantum</code>, the
              library the client uses, so the tests also check that the host accepts what the client produces.
            </p>
            <Code file="contracts/mldsa-simple-account/src/test.rs">{[
              rustTest(testSource, 'check_auth'),
              rustTest(testSource, 'valid_signature_is_accepted'),
              rustTest(testSource, 'signature_with_a_context_string_is_rejected'),
            ].join('\n\n')}</Code>
            <p className="d-note">Also covered: a signature over another payload, a signature by another key, one flipped bit, and a 64-byte value in place of the signature.</p>
          </Section>

          <Section id="client" title="Sign from a client">
            <p>
              The client uses the <a href="https://github.com/stellar/js-stellar-sdk">Stellar JavaScript SDK</a> for
              transactions and <a href="https://github.com/paulmillr/noble-post-quantum">@noble/post-quantum</a> for
              ML-DSA. Excerpts from <code>scripts/simple-account.ts</code>.
            </p>
            <h3>Deploy with the public key</h3>
            <p>The constructor argument is the 1,952-byte public key as <code>Bytes</code>.</p>
            <Code file="scripts/simple-account.ts">{`${scriptSection(scriptSource, '1.')}\n\n${scriptSection(scriptSource, '2.')}`}</Code>
            <h3>Authorize a transfer from the account</h3>
            <ol className="d-steps">
              <li>Simulate the call. The simulation returns the authorization entry the account must sign.</li>
              <li><code>authorizeEntry</code> sets the expiration ledger and passes the 32-byte signature payload to the callback. The callback signs it and returns the signature as an <code>ScVal</code>, which becomes the entry's signature and the <code>signature</code> argument of <code>__check_auth</code>.</li>
              <li>Simulate again with the signed entry. <code>__check_auth</code> runs here, so a bad signature fails before anything is submitted, and the simulation includes the verification cost in the resource fee.</li>
              <li>The fee payer signs the envelope with its Ed25519 key and submits.</li>
            </ol>
            <Code file="scripts/simple-account.ts">{scriptSection(scriptSource, '4.')}</Code>
          </Section>

          <Section id="testnet" title="On testnet">
            <p>One run of <code>npm run simple-account</code>, {new Date(run.updatedAt).toISOString().slice(0, 10)}. Testnet resets remove these entries; rerun the script for fresh ones.</p>
            <div className="d-table-wrap">
              <table className="d-table">
                <tbody>
                  <tr><th scope="row">Account</th><td><a className="mono" href={`${EXPERT}/contract/${run.account}`}>{short(run.account)}</a></td></tr>
                  <tr><th scope="row">Upload Wasm</th><td><a className="mono" href={`${EXPERT}/tx/${run.transactions.upload}`}>{short(run.transactions.upload)}</a></td></tr>
                  <tr><th scope="row">Deploy (constructor stores the key)</th><td><a className="mono" href={`${EXPERT}/tx/${run.transactions.deploy}`}>{short(run.transactions.deploy)}</a></td></tr>
                  <tr><th scope="row">Fund with 100 XLM</th><td><a className="mono" href={`${EXPERT}/tx/${run.transactions.fund}`}>{short(run.transactions.fund)}</a></td></tr>
                  <tr><th scope="row">Send 10 XLM, ML-DSA-65 authorized</th><td><a className="mono" href={`${EXPERT}/tx/${run.transactions.transfer}`}>{short(run.transactions.transfer)}</a></td></tr>
                  <tr><th scope="row">Transfer envelope size</th><td className="mono">{run.transfer.envelopeBytes.toLocaleString('en-US')} bytes</td></tr>
                  <tr><th scope="row">Transfer fee charged</th><td className="mono">{stroops(run.transfer.feeCharged)} stroops</td></tr>
                  <tr><th scope="row">Same transfer, one bit flipped</th><td className="mono">{run.forgeError.replace(/^HostError: /, '')} at simulation</td></tr>
                </tbody>
              </table>
            </div>
          </Section>

          <Section id="standards" title="Use with Stellar standards">
            <dl className="d-dl">
              <dt><a href={SEP('0041')}>SEP-41</a> tokens and Stellar Asset Contracts</dt>
              <dd>
                A token's <code>transfer</code>, <code>approve</code> and <code>burn</code> call <code>require_auth</code> on
                the <code>from</code> address. When that address is this account, the host runs its <code>__check_auth</code>,
                so the account can hold and move any SEP-41 token. The example moves XLM through the native asset's
                Stellar Asset Contract. Other classic assets work the same way through their own SAC, and a contract
                address holds a SAC balance without a trustline.
              </dd>
              <dt><a href={SEP('0045')}>SEP-45</a> web authentication for contract accounts</dt>
              <dd>
                SEP-45 (draft) authenticates <code>C…</code> accounts to anchors and other services. Its challenge is a set of
                authorization entries; the client signs the entry for its account and the server verifies it by
                simulation, which runs <code>__check_auth</code>. The <code>authorizeEntry</code> callback above is the
                signing step for this account.
              </dd>
              <dt><a href={CAP_87}>CAP-0087</a></dt>
              <dd>Defines <code>verify_sig_ml_dsa_44</code>, <code>verify_sig_ml_dsa_65</code> and <code>verify_sig_ml_dsa_87</code> (FIPS 204 <code>ML-DSA.Verify</code>, external interface), their costs, and their behavior on malformed input. soroban-sdk 30 exposes them as <code>env.crypto().ml_dsa_*_verify</code>.</dd>
            </dl>
          </Section>

          <Section id="next" title="Next steps">
            <ul>
              <li><strong>Smart accounts with several signers.</strong> The <a href="./">interactive demo</a> registers an ML-DSA-65 key on an OpenZeppelin smart account through a verifier contract (<code>contracts/mldsa-verifier</code>), next to an Ed25519 signer, with context rules and policies.</li>
              <li><strong>Key rotation.</strong> Add a function that replaces the stored key and calls <code>env.current_contract_address().require_auth()</code>, so the current key must sign the change.</li>
              <li><strong>Spending rules.</strong> Inspect <code>auth_contexts</code> in <code>__check_auth</code> to restrict which contracts and functions the key may authorize.</li>
            </ul>
            <h3>Source files</h3>
            <ul className="d-files mono">
              <li>contracts/mldsa-simple-account/src/lib.rs</li>
              <li>contracts/mldsa-simple-account/src/test.rs</li>
              <li>contracts/mldsa-simple-account/src/test_vectors.rs <span className="dim">(generated by scripts/gen-test-vectors.ts)</span></li>
              <li>scripts/simple-account.ts</li>
            </ul>
          </Section>
        </main>
      </div>
      <footer className="foot">
        <p>Draft. Testnet example code, not audited. Code on this page is cut at build time from the files listed above.</p>
      </footer>
    </>
  );
}
