import type { ReactNode } from 'react';
import { ArrowLeftIcon, FileTextIcon, LinkIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ModeToggle } from '../components/mode-toggle.tsx';
import contractSource from '../../../contracts/mldsa-simple-account/src/lib.rs?raw';
import testSource from '../../../contracts/mldsa-simple-account/src/test.rs?raw';
import cargoSource from '../../../contracts/mldsa-simple-account/Cargo.toml?raw';
import scriptSource from '../../../scripts/simple-account.ts?raw';
import run from '../../../deployments/simple-account-testnet.json';
import { rustTest, scriptSection, withoutTestModules } from './sections.ts';

const EXPERT = 'https://stellar.expert/explorer/testnet';
const SEP = (n: string) => `https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-${n}.md`;
const CAP_87 = 'https://github.com/stellar/stellar-protocol/blob/master/core/cap-0087.md';
const CAP_71_02 = 'https://github.com/stellar/stellar-protocol/blob/master/core/cap-0071-02.md';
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
    <Card className="gap-0 py-0">
      {file && (
        <div className="flex items-center gap-2 border-b bg-muted/50 px-4 py-2 font-mono text-xs break-all text-muted-foreground">
          <FileTextIcon className="size-3.5 shrink-0" aria-hidden="true" />{file}
        </div>
      )}
      <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed [tab-size:4]"><code>{children}</code></pre>
    </Card>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="flex scroll-mt-20 flex-col gap-4 pt-10">
      <h2 id={`${id}-h`} className="group scroll-m-20 border-b pb-2 text-2xl font-semibold tracking-tight">
        <a href={`#${id}`} className="inline-flex items-center gap-2">
          {title}
          <LinkIcon className="size-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
        </a>
      </h2>
      {children}
    </section>
  );
}

function H3({ children }: { children: ReactNode }) {
  return <h3 className="mt-2 scroll-m-20 text-lg font-semibold tracking-tight">{children}</h3>;
}

function Steps({ children }: { children: ReactNode }) {
  return <ol className="ml-6 flex list-decimal flex-col gap-2 marker:font-mono marker:text-muted-foreground">{children}</ol>;
}

function Bullets({ children, className }: { children: ReactNode; className?: string }) {
  return <ul className={cn('ml-6 flex list-disc flex-col gap-2', className)}>{children}</ul>;
}

function Terms({ children }: { children: ReactNode }) {
  return <dl className="flex flex-col gap-1 [&_dd]:text-muted-foreground [&_dt]:mt-3 [&_dt]:font-medium [&_dt:first-child]:mt-0">{children}</dl>;
}

const short = (s: string) => `${s.slice(0, 6)}…${s.slice(-6)}`;
const stroops = (n: string) => Number(n).toLocaleString('en-US');

export function DocsPage() {
  return (
    <>
      <header className="sticky top-0 z-10 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 md:px-8">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <Badge variant="outline">Draft</Badge>
            <span className="truncate text-muted-foreground">Proposed for the Stellar developer docs and soroban-examples. Example code, not audited.</span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button variant="ghost" size="sm" render={<a href="./" />} nativeButton={false}><ArrowLeftIcon data-icon="inline-start" />Interactive demo</Button>
            <ModeToggle />
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-4 md:px-8 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <nav className="hidden lg:block" aria-label="On this page">
          <div className="sticky top-20 pt-10">
            <p className="mb-3 text-sm font-medium">On this page</p>
            <ol className="flex flex-col gap-2 border-l text-sm">
              {TOC.map(([id, t]) => <li key={id}><a href={`#${id}`} className="-ml-px block border-l border-transparent pl-3 text-muted-foreground transition-colors hover:border-foreground hover:text-foreground">{t}</a></li>)}
            </ol>
          </div>
        </nav>
        <main className="flex max-w-3xl min-w-0 flex-col gap-4 py-10 leading-7 [&_:is(p,li,dd,dt)_a]:font-medium [&_:is(p,li,dd,dt)_a]:underline [&_:is(p,li,dd,dt)_a]:underline-offset-4">
          <p className="text-sm text-muted-foreground">Example contracts · Accounts</p>
          <h1 className="scroll-m-20 text-4xl font-semibold tracking-tight text-balance">ML-DSA account</h1>
          <p className="text-xl text-muted-foreground">
            An account contract whose only signer is one ML-DSA-65 key. It follows
            the <a href={SIMPLE_ACCOUNT}>simple account</a> example: the constructor stores a public key,
            and <code>__check_auth</code> accepts a call only when it carries a valid signature of the
            signature payload by that key.
          </p>

          <Section id="overview" title="Overview">
            <p>
              ML-DSA (FIPS 204) signatures are verified on chain with the <code>ml_dsa_65_verify</code> host
              function, added in Protocol 30 by <a href={CAP_87}>CAP-0087</a>. Protocol 30 is live on testnet and mainnet.
              The contract is about 60 lines of Rust and compiles to a 4 KB Wasm program.
            </p>
            <Bullets>
              <li>The account is a contract address (<code>C…</code>). It holds SEP-41 and Stellar Asset Contract token balances and authorizes contract calls.</li>
              <li>The ML-DSA key never signs the transaction envelope. It signs the account's authorization entry; a separate Stellar account (<code>G…</code>) is the transaction source and pays the fee.</li>
              <li>One key controls the account. There is no admin, key rotation, recovery or upgrade function; they are left out to keep the example short. Use a separate key for each account.</li>
            </Bullets>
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
            <Steps>
              <li>A contract calls <code>require_auth()</code> on the account's address. In this example that is the native asset contract executing <code>transfer(from = account, …)</code>.</li>
              <li>The host computes the <strong>signature payload</strong>: SHA-256 of the entry's XDR <code>HashIdPreimage</code>. It covers the network ID, a nonce, the expiration ledger and the full invocation tree being authorized. For <code>SOROBAN_CREDENTIALS_ADDRESS_V2</code> entries (<a href={CAP_71_02}>CAP-71-02</a>, Protocol 27), which current SDKs produce, the preimage is <code>SorobanAuthorizationWithAddress</code> and also includes the account's address. Legacy <code>SOROBAN_CREDENTIALS_ADDRESS</code> entries use <code>SorobanAuthorization</code>, without the address.</li>
              <li>The host calls the account's <code>__check_auth(signature_payload, signature, auth_contexts)</code>. <code>signature</code> is whatever value the client put in the authorization entry; here, 3,309 bytes.</li>
              <li>The account loads its public key and calls <code>ml_dsa_65_verify</code>. A signature that does not verify traps with <code>Error(Crypto, InvalidInput)</code>, and the whole transaction fails. On success it extends the account's TTL.</li>
            </Steps>
            <p>The payload binds the signature to the network, the call tree and, with V2 credentials, the account. The host records each used nonce until the entry expires and rejects a reused nonce or an expired entry, so a signed entry works once.</p>
          </Section>

          <Section id="code" title="Code">
            <Code file="contracts/mldsa-simple-account/src/lib.rs">{withoutTestModules(contractSource)}</Code>
            <H3>What to notice</H3>
            <Terms>
              <dt><code>type Signature = BytesN&lt;3309&gt;</code></dt>
              <dd>The account defines its own signature type. The contract entry point that soroban-sdk generates converts the entry's signature value into it, so a value of any other type or length fails before verification runs.</dd>
              <dt><code>BytesN&lt;1952&gt;</code> in instance storage, and <code>extend_ttl</code></dt>
              <dd>The full public key is stored with the contract instance, which has a TTL like any persistent entry. After a valid signature, <code>__check_auth</code> extends the instance and the contract code to 7 days whenever less than 6 remain, the values the soroban-examples token contract uses, so an account in use stays live and most calls pay no extension rent. An account left unused longer is archived and must be restored before it can sign; anyone can also extend its TTL with an <code>ExtendFootprintTTL</code> operation.</dd>
              <dt>Empty context string</dt>
              <dd>FIPS 204 lets a signer bind a context string (0–255 bytes) into the signature. The account verifies with an empty context, which is the default in ML-DSA libraries. A signer that sets a context produces signatures this account rejects. If you choose a context, use the same bytes in the contract and the client.</dd>
              <dt><code>_auth_contexts</code> is unused</dt>
              <dd>The account allows any call its key signs, including contract deployments, which the SDK's own <code>CustomAccountInterface</code> example rejects. To restrict it, for example to spending limits or allowed contracts, inspect each <code>Context</code> here, as the <a href="https://github.com/stellar/soroban-examples/tree/main/account">account</a> example does.</dd>
            </Terms>
            <Code file="contracts/mldsa-simple-account/Cargo.toml">{cargoSource.split('\n[profile.release]')[0].trim()}</Code>
          </Section>

          <Section id="sizes" title="Key and signature sizes">
            <p>Protocol 30 has host functions for all three ML-DSA parameter sets. The example uses ML-DSA-65; switching sets changes the two byte lengths and the host function.</p>
            <Card className="py-0">
              <Table>
                <TableHeader><TableRow><TableHead>Scheme</TableHead><TableHead>Host function</TableHead><TableHead className="text-right">Public key</TableHead><TableHead className="text-right">Signature</TableHead></TableRow></TableHeader>
                <TableBody>
                  <TableRow><TableCell>ML-DSA-44</TableCell><TableCell><code>ml_dsa_44_verify</code></TableCell><TableCell className="text-right font-mono tabular-nums">1,312 B</TableCell><TableCell className="text-right font-mono tabular-nums">2,420 B</TableCell></TableRow>
                  <TableRow className="bg-muted/50 font-medium"><TableCell>ML-DSA-65</TableCell><TableCell><code>ml_dsa_65_verify</code></TableCell><TableCell className="text-right font-mono tabular-nums">1,952 B</TableCell><TableCell className="text-right font-mono tabular-nums">3,309 B</TableCell></TableRow>
                  <TableRow><TableCell>ML-DSA-87</TableCell><TableCell><code>ml_dsa_87_verify</code></TableCell><TableCell className="text-right font-mono tabular-nums">2,592 B</TableCell><TableCell className="text-right font-mono tabular-nums">4,627 B</TableCell></TableRow>
                  <TableRow><TableCell>Ed25519 (simple account)</TableCell><TableCell><code>ed25519_verify</code></TableCell><TableCell className="text-right font-mono tabular-nums">32 B</TableCell><TableCell className="text-right font-mono tabular-nums">64 B</TableCell></TableRow>
                </TableBody>
              </Table>
            </Card>
            <p>The signature travels in the transaction's authorization entry, so it counts toward the transaction size and its fee.</p>
          </Section>

          <Section id="tests" title="Tests">
            <p>
              The tests sign with the RustCrypto <code>ml-dsa</code> crate. Most call <code>__check_auth</code> the way
              the host does, through <code>env.try_invoke_contract_check_auth</code>, and check the exact error. One
              transfers a Stellar Asset Contract token with a real authorization entry, so <code>require_auth</code>,
              the signature payload and the nonce check all run, and a replay of the same entry fails. One more uses
              a signature from <code>@noble/post-quantum</code> (<code>test_vectors.rs</code>), the library the client
              uses, to check that the host accepts what the client produces.
            </p>
            <Code file="contracts/mldsa-simple-account/src/test.rs">{[
              rustTest(testSource, 'Key'),
              rustTest(testSource, 'key'),
              rustTest(testSource, 'sign_with_context'),
              rustTest(testSource, 'sign'),
              rustTest(testSource, 'deploy'),
              rustTest(testSource, 'check_auth'),
              rustTest(testSource, 'crypto_invalid_input'),
              rustTest(testSource, 'valid_signature_is_accepted'),
              rustTest(testSource, 'signature_with_a_context_string_is_rejected'),
            ].join('\n\n')}</Code>
            <H3>A token transfer through <code>require_auth</code></H3>
            <Code file="contracts/mldsa-simple-account/src/test.rs">{[
              rustTest(testSource, 'token_transfer_is_authorized_by_an_ml_dsa_signature'),
              rustTest(testSource, 'signed_entry'),
            ].join('\n\n')}</Code>
            <p className="text-sm text-muted-foreground">Also covered: a signature over another payload, a signature by another key, one flipped bit, and a 64-byte value in place of the signature. Run them with <code>cargo test</code>.</p>
          </Section>

          <Section id="client" title="Sign from a client">
            <p>
              The client uses the <a href="https://github.com/stellar/js-stellar-sdk">Stellar JavaScript SDK</a> for
              transactions and <a href="https://github.com/paulmillr/noble-post-quantum">@noble/post-quantum</a> for
              ML-DSA. Excerpts from <code>scripts/simple-account.ts</code>.
            </p>
            <H3>Setup and helpers</H3>
            <Code file="scripts/simple-account.ts">{`${scriptSource.slice(scriptSource.indexOf('import '), scriptSource.indexOf('const WASM_PATH')).trim()}\n\n${scriptSection(scriptSource, 'helpers')}`}</Code>
            <H3>Deploy with the public key</H3>
            <p>The constructor argument is the 1,952-byte public key as <code>Bytes</code>.</p>
            <Code file="scripts/simple-account.ts">{`${scriptSection(scriptSource, '1.')}\n\n${scriptSection(scriptSource, '2.')}`}</Code>
            <H3>Authorize a transfer from the account</H3>
            <Steps>
              <li>Simulate the call. The simulation returns the authorization entry the account must sign.</li>
              <li><code>authorizeEntry</code> sets the expiration ledger and passes the 32-byte signature payload to the callback. The callback signs it and returns the signature as an <code>ScVal</code>, which becomes the entry's signature and the <code>signature</code> argument of <code>__check_auth</code>.</li>
              <li>Simulate again with the signed entry. This step is required: the first simulation does not run <code>__check_auth</code> for a contract account and assumes a small signature, so its resource estimate is too low for a 3,309-byte ML-DSA signature and its verification. The second simulation runs <code>__check_auth</code>, so a bad signature also fails here, before anything is submitted.</li>
              <li>The fee payer signs the envelope with its Ed25519 key and submits. A contract address cannot be a transaction source.</li>
            </Steps>
            <Code file="scripts/simple-account.ts">{scriptSection(scriptSource, '4.')}</Code>
          </Section>

          <Section id="testnet" title="On testnet">
            <p>One run of <code>npm run simple-account</code>, {new Date(run.updatedAt).toISOString().slice(0, 10)}. Testnet resets remove these entries; rerun the script for fresh ones.</p>
            <Card className="py-0">
              <Table>
                <TableBody>
                  <TableRow><TableHead scope="row" className="font-normal whitespace-normal text-muted-foreground">Account</TableHead><TableCell><a className="font-mono underline underline-offset-4" href={`${EXPERT}/contract/${run.account}`}>{short(run.account)}</a></TableCell></TableRow>
                  <TableRow><TableHead scope="row" className="font-normal whitespace-normal text-muted-foreground">Upload Wasm</TableHead><TableCell><a className="font-mono underline underline-offset-4" href={`${EXPERT}/tx/${run.transactions.upload}`}>{short(run.transactions.upload)}</a></TableCell></TableRow>
                  <TableRow><TableHead scope="row" className="font-normal whitespace-normal text-muted-foreground">Deploy (constructor stores the key)</TableHead><TableCell><a className="font-mono underline underline-offset-4" href={`${EXPERT}/tx/${run.transactions.deploy}`}>{short(run.transactions.deploy)}</a></TableCell></TableRow>
                  <TableRow><TableHead scope="row" className="font-normal whitespace-normal text-muted-foreground">Fund with 100 XLM</TableHead><TableCell><a className="font-mono underline underline-offset-4" href={`${EXPERT}/tx/${run.transactions.fund}`}>{short(run.transactions.fund)}</a></TableCell></TableRow>
                  <TableRow><TableHead scope="row" className="font-normal whitespace-normal text-muted-foreground">Send 10 XLM, ML-DSA-65 authorized</TableHead><TableCell><a className="font-mono underline underline-offset-4" href={`${EXPERT}/tx/${run.transactions.transfer}`}>{short(run.transactions.transfer)}</a></TableCell></TableRow>
                  <TableRow><TableHead scope="row" className="font-normal whitespace-normal text-muted-foreground">Transfer envelope size</TableHead><TableCell className="font-mono">{run.transfer.envelopeBytes.toLocaleString('en-US')} bytes</TableCell></TableRow>
                  <TableRow><TableHead scope="row" className="font-normal whitespace-normal text-muted-foreground">Transfer fee charged</TableHead><TableCell className="font-mono">{stroops(run.transfer.feeCharged)} stroops</TableCell></TableRow>
                  <TableRow><TableHead scope="row" className="font-normal whitespace-normal text-muted-foreground">Same transfer, one bit flipped</TableHead><TableCell className="font-mono">{run.forgeError.replace(/^HostError: /, '')} at simulation</TableCell></TableRow>
                </TableBody>
              </Table>
            </Card>
          </Section>

          <Section id="standards" title="Use with Stellar standards">
            <Terms>
              <dt><a href={SEP('0041')}>SEP-41</a> tokens and Stellar Asset Contracts</dt>
              <dd>
                A token's <code>transfer</code>, <code>approve</code> and <code>burn</code> call <code>require_auth</code> on
                the <code>from</code> address. When that address is this account, the host runs its <code>__check_auth</code>,
                so the account can hold and move any SEP-41 token. The example moves XLM through the native asset's
                Stellar Asset Contract. Other classic assets work the same way through their own SAC, and a contract
                address holds a SAC balance without a trustline. If the issuer sets <code>AUTH_REQUIRED</code>, a new
                contract balance starts unauthorized until the issuer authorizes it (CAP-46-06). SEP-41 is a draft.
              </dd>
              <dt><a href={SEP('0045')}>SEP-45</a> web authentication for contract accounts</dt>
              <dd>
                SEP-45 (draft) authenticates <code>C…</code> accounts to anchors and other services. Its challenge is a set of
                authorization entries; the client signs the entry for its account and the server verifies it by
                simulation, which runs <code>__check_auth</code>. The <code>authorizeEntry</code> callback above should
                work as the signing step for this account. This example has not been tested against a SEP-45 server.
              </dd>
              <dt><a href={CAP_87}>CAP-0087</a></dt>
              <dd>Defines <code>verify_sig_ml_dsa_44</code>, <code>verify_sig_ml_dsa_65</code> and <code>verify_sig_ml_dsa_87</code> (FIPS 204 <code>ML-DSA.Verify</code>, external interface), their costs, and their behavior on malformed input. soroban-sdk 30 exposes them as <code>env.crypto().ml_dsa_*_verify</code>.</dd>
            </Terms>
          </Section>

          <Section id="next" title="Next steps">
            <Bullets>
              <li><strong>Smart accounts with several signers.</strong> The <a href="./">interactive demo</a> registers an ML-DSA-65 key on an OpenZeppelin smart account through a verifier contract (<code>contracts/mldsa-verifier</code>), next to an Ed25519 signer, with context rules and policies.</li>
              <li><strong>Key rotation.</strong> Add a function that replaces the stored key and calls <code>env.current_contract_address().require_auth()</code>, so the current key must sign the change.</li>
              <li><strong>Spending rules.</strong> Inspect <code>auth_contexts</code> in <code>__check_auth</code> to restrict which contracts and functions the key may authorize.</li>
            </Bullets>
            <H3>Source files</H3>
            <Bullets className="font-mono text-sm">
              <li>contracts/mldsa-simple-account/src/lib.rs</li>
              <li>contracts/mldsa-simple-account/src/test.rs</li>
              <li>contracts/mldsa-simple-account/src/test_vectors.rs <span className="text-muted-foreground">(generated by scripts/gen-test-vectors.ts)</span></li>
              <li>scripts/simple-account.ts</li>
            </Bullets>
          </Section>
        </main>
      </div>
      <Separator />
      <footer className="mx-auto max-w-6xl px-4 py-6 text-xs text-muted-foreground md:px-8">
        Draft. Example code, not audited. Code on this page is cut at build time from the files listed above.
      </footer>
    </>
  );
}
