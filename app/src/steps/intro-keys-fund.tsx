import { useMemo } from 'react';
import { MLDSA_SEED_INFO, fundWithFriendbot, generatePhrase, mldsaFingerprint, mldsaSign, xlmBalance } from '../core.ts';
import { DEPLOYMENT, keysFor, server } from '../chain.ts';
import { useHealth, refreshHealth } from '../health.ts';
import { update, useDemo } from '../state.ts';
import { hex, hexPreview, num, when, xlm } from '../lib/format.ts';
import { KeySizes } from '../components/charts.tsx';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  ActionButton, AddrLink, Callout, Captured, DataList, Done, Empty, ErrorBox, H3, Lede, List, Mono, Note, P, Panel, Reveal, Row, SchemeChip, useAction,
} from '../components/common.tsx';
import { CodeView } from '../components/CodeView.tsx';

// ---- 1. Intro ------------------------------------------------------------------

export function IntroLeft() {
  return (
    <>
      <Lede>Every Stellar account today is controlled by an Ed25519 key. A large enough quantum computer could compute an Ed25519 private key from its public key, and public keys are on the ledger for anyone to read.</Lede>
      <P>ML-DSA (FIPS 204) is a signature scheme built on lattice problems, which quantum computers are not known to break. Protocol 30 added host functions that verify ML-DSA signatures inside Soroban contracts (CAP-0087). A smart account can use them to require an ML-DSA signature before it moves funds.</P>
      <P>In this walkthrough you create an ML-DSA-65 key, deploy an OpenZeppelin smart account whose only signer is that key, and send XLM from it. Each action is a real testnet transaction. The right pane shows what landed, decoded from XDR.</P>
      <H3>Components</H3>
      <List>
        <li><strong>Smart account.</strong> The OpenZeppelin multisig account from <code>stellar-contracts</code> v0.9.0-rc.1, unmodified. Its <code>__check_auth</code> decides whether a call is authorized.</li>
        <li><strong>Verifier contract.</strong> A small contract that checks one signature scheme. The account stores a verifier address and a key for each signer and calls <code>verify</code> on that verifier.</li>
        <li><strong>ML-DSA verifier.</strong> Written for this demo. It calls the host function <code>verify_sig_ml_dsa_65</code>.</li>
      </List>
      <Card size="sm">
        <CardHeader><CardTitle>Limits</CardTitle></CardHeader>
        <CardContent>
        <List>
          <li>Testnet only. The network is fixed in the code and cannot be changed from this page.</li>
          <li>The ML-DSA verifier is unaudited demo code.</li>
          <li>ML-DSA alone is the simplest setup. The recommended setup is hybrid, where ML-DSA and Ed25519 are both required. Step 8 upgrades the account to it.</li>
          <li>The way the 24-word phrase becomes an ML-DSA key is specific to this demo. No Stellar standard defines it.</li>
        </List>
        </CardContent>
      </Card>
    </>
  );
}

export function IntroRight() {
  const h = useHealth();
  const d = h.deployment;
  return (
    <>
      <Empty>Nothing created yet. As you go, this pane shows your keys, the account address, every transaction decoded from XDR, its fee split and its CPU instructions, all read from testnet.</Empty>
      <Panel title="Shared contracts on testnet" sub="Deployed once by npm run deploy and listed in deployments/testnet.json. Every visitor's account points at these verifiers.">
        <DataList>
          <Row label="ML-DSA-65 verifier"><AddrLink address={DEPLOYMENT.mldsaVerifier} /></Row>
          <Row label="Ed25519 verifier"><AddrLink address={DEPLOYMENT.ed25519Verifier} /></Row>
          <Row label="Account program (wasm hash)"><Mono className="break-all">{DEPLOYMENT.accountWasm}</Mono></Row>
          <Row label="Account source">{DEPLOYMENT.openzeppelin}</Row>
        </DataList>
        {d.status === 'checking' && <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status"><Spinner />Checking the ledger for these contracts</p>}
        {d.status === 'ok' && <Done label="All three found on the ledger">at ledger {num(d.ledger)}, checked {when(d.checkedAt)}.</Done>}
        {d.status === 'error' && <ErrorBox error={d.error} onRetry={() => void refreshHealth()} />}
      </Panel>
    </>
  );
}

// ---- 2. Create keys ------------------------------------------------------------

export function KeysLeft() {
  const s = useDemo();
  const create = () =>
    update((st) => ({ ...st, phrase: generatePhrase(), keysCreatedAt: new Date().toISOString() }));
  return (
    <>
      <Lede>One 24-word recovery phrase produces every key this demo uses.</Lede>
      <P>The phrase follows BIP-39: 24 words encode 256 bits of randomness plus an 8-bit checksum. A quantum computer running Grover's search could test keys faster, which halves the effective strength of a symmetric secret. 256 bits leave about 128 bits of security against that search.</P>
      {!s.phrase ? (
        <Button size="lg" className="self-start" onClick={create}>Create keys</Button>
      ) : (
        <>
          <Card size="sm">
            <CardContent>
              <ol className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono text-sm sm:grid-cols-3 md:grid-cols-4" aria-label="Recovery phrase">
                {s.phrase.split(' ').map((w, i) => (
                  <li key={i} className="flex items-baseline gap-2">
                    <span className="w-5 text-right text-xs tabular-nums text-muted-foreground">{i + 1}</span>{w}
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
          <Note>Generated in this browser {s.keysCreatedAt ? when(s.keysCreatedAt) : ''}. It is stored unencrypted in localStorage so the page can sign without asking. Use it only on testnet. There is no import: a demo should never hold a real phrase.</Note>
        </>
      )}
      <H3>Key derivation</H3>
      <Card size="sm" className="py-0">
        <Table>
          <TableHeader>
            <TableRow><TableHead>Key</TableHead><TableHead>Derivation</TableHead><TableHead>Used for</TableHead></TableRow>
          </TableHeader>
          <TableBody className="[&_td]:align-top [&_td]:whitespace-normal">
            <TableRow><TableCell className="font-medium">Fee payer</TableCell><TableCell className="font-mono text-xs">Ed25519, SEP-5 path m/44'/148'/0'</TableCell><TableCell>Pays fees and signs every transaction envelope</TableCell></TableRow>
            <TableRow><TableCell className="font-medium">ML-DSA-65 key</TableCell><TableCell className="font-mono text-xs break-words">seed = HKDF-SHA256(BIP-39 seed, salt = empty, info = "{MLDSA_SEED_INFO}"), 32 bytes</TableCell><TableCell>The smart account's signer</TableCell></TableRow>
            <TableRow><TableCell className="font-medium">Ed25519 signer</TableCell><TableCell className="font-mono text-xs">Ed25519, SEP-5 path m/44'/148'/1'</TableCell><TableCell>The comparison account in step 7 and the hybrid upgrade in step 8</TableCell></TableRow>
          </TableBody>
        </Table>
      </Card>
      <Callout>The phrase-to-ML-DSA step is specific to this demo. It is not a Stellar standard, and a wallet built on another derivation would produce a different ML-DSA key from the same words.</Callout>
      <P>The ML-DSA seed is 32 bytes, the same size as an Ed25519 seed. The 4,032-byte private key and the 1,952-byte public key are both recomputed from it.</P>
      <CodeView step={2} />
    </>
  );
}

export function KeysRight() {
  const s = useDemo();
  const measured = useMemo(() => {
    if (!s.phrase) return null;
    const k = keysFor(s.phrase);
    const msg = new TextEncoder().encode('size check, signed in this browser');
    const digest = new Uint8Array(32);
    digest.set(msg.subarray(0, 32));
    return {
      k,
      fingerprint: mldsaFingerprint(k.mldsa.publicKey),
      mldsaSig: mldsaSign(digest, k.mldsa.secretKey).length,
      edSig: k.feePayer.sign(digest).length,
    };
  }, [s.phrase]);
  if (!measured) return <Empty>Nothing on chain yet. After you create keys, this pane shows the three derived keys, their sizes next to Ed25519, and the 32-byte fingerprint the account will store.</Empty>;
  const { k } = measured;
  return (
    <>
      <p className="text-sm text-muted-foreground">Nothing on chain yet. These keys exist only in this browser.</p>
      <Panel title="Derived keys">
        <DataList>
          <Row label="Fee payer (Ed25519)"><Mono className="break-all">{k.feePayer.publicKey()}</Mono></Row>
          <Row label="Ed25519 signer"><Mono className="break-all">{k.ed25519Signer.publicKey()}</Mono></Row>
          <Row label="ML-DSA-65 public key">
            <Mono>{num(k.mldsa.publicKey.length)} bytes</Mono> <Mono className="text-muted-foreground">{hexPreview(k.mldsa.publicKey, 12)}</Mono>
            <Reveal label={`All ${num(k.mldsa.publicKey.length)} bytes`}><p className="max-h-40 overflow-y-auto font-mono text-xs break-all text-muted-foreground">{hex(k.mldsa.publicKey)}</p></Reveal>
          </Row>
          <Row label="Fingerprint, sha256(public key)"><Mono className="break-all">{hex(measured.fingerprint)}</Mono> <span className="text-muted-foreground">{measured.fingerprint.length} bytes. The account will store this.</span></Row>
        </DataList>
      </Panel>
      <Panel title="Key and signature sizes" sub="Measured from these keys: lengths of the public keys and of one signature each made in this browser.">
        <KeySizes rows={[
          { name: 'Ed25519', scheme: 'ed', publicKey: k.feePayer.rawPublicKey().length, signature: measured.edSig },
          { name: 'ML-DSA-65', scheme: 'pq', publicKey: k.mldsa.publicKey.length, signature: measured.mldsaSig },
        ]} />
        <Table>
          <TableHeader>
            <TableRow><TableHead>Bytes</TableHead><TableHead className="text-right">Ed25519</TableHead><TableHead className="text-right">ML-DSA-65</TableHead></TableRow>
          </TableHeader>
          <TableBody className="[&_td+td]:text-right [&_td+td]:font-mono [&_td+td]:tabular-nums">
            <TableRow><TableCell>Seed (what the phrase restores)</TableCell><TableCell>32</TableCell><TableCell>32</TableCell></TableRow>
            <TableRow><TableCell>Private key in memory</TableCell><TableCell>32</TableCell><TableCell>{num(k.mldsa.secretKey.length)}</TableCell></TableRow>
            <TableRow><TableCell>Public key</TableCell><TableCell>{k.feePayer.rawPublicKey().length}</TableCell><TableCell>{num(k.mldsa.publicKey.length)}</TableCell></TableRow>
            <TableRow><TableCell>Signature</TableCell><TableCell>{measured.edSig}</TableCell><TableCell>{num(measured.mldsaSig)}</TableCell></TableRow>
          </TableBody>
        </Table>
        <div className="flex flex-wrap gap-2"><SchemeChip scheme="ed" /><SchemeChip scheme="pq" /></div>
      </Panel>
    </>
  );
}

// ---- 3. Fund the fee payer -----------------------------------------------------

export function FundFeePayerLeft() {
  const s = useDemo();
  const a = useAction();
  const fund = () =>
    a.run(async (progress) => {
      const k = keysFor(s.phrase!);
      progress('Asking Friendbot to create and fund the fee payer');
      await fundWithFriendbot(server, k.feePayer.publicKey());
      progress('Reading the balance');
      const bal = await xlmBalance(server, k.feePayer.publicKey(), k.feePayer.publicKey());
      const at = new Date().toISOString();
      update((st) => ({ ...st, feePayer: { fundedAt: at, balance: bal.toString(), balanceAt: at } }));
    }, 'Contacting Friendbot');
  return (
    <>
      <Lede>A smart account cannot submit a transaction by itself. Every transaction still needs a classic G-account.</Lede>
      <P>That account is the transaction source. It supplies the sequence number, a counter that prevents replays, pays the fee, and signs the envelope with Ed25519. The smart account's ML-DSA signature authorizes the contract call inside the envelope.</P>
      <P>Here the fee payer is the Ed25519 key at <code>m/44'/148'/0'</code>. Friendbot is the testnet faucet: it creates the account and sends it test XLM.</P>
      <Callout>A quantum attacker could forge this envelope signature and spend the fee payer's XLM. They could not move funds out of the smart account, which needs the ML-DSA signature. Keep fee-payer balances small.</Callout>
      {s.feePayer ? (
        <Done label="Funded">{when(s.feePayer.fundedAt)}.</Done>
      ) : (
        <ActionButton label="Fund fee payer with Friendbot" onClick={fund} state={a.state} onRetry={a.retry} />
      )}
      <CodeView step={3} />
    </>
  );
}

export function FundFeePayerRight() {
  const s = useDemo();
  const a = useAction();
  if (!s.phrase) return <Empty>Create keys first.</Empty>;
  const k = keysFor(s.phrase);
  const refresh = () =>
    a.run(async () => {
      const bal = await xlmBalance(server, k.feePayer.publicKey(), k.feePayer.publicKey());
      update((st) => ({ ...st, feePayer: st.feePayer && { ...st.feePayer, balance: bal.toString(), balanceAt: new Date().toISOString() } }));
    }, 'Reading balance');
  return (
    <Panel title="Fee payer" aside={<SchemeChip scheme="ed">Envelope signer · Ed25519</SchemeChip>}>
      <DataList>
        <Row label="G-address"><AddrLink address={k.feePayer.publicKey()} /></Row>
        <Row label="Balance">
          {s.feePayer ? <Mono>{xlm(s.feePayer.balance)}</Mono> : <span className="text-muted-foreground">The balance appears here once Friendbot funds the account.</span>}
        </Row>
      </DataList>
      {s.feePayer && (
        <>
          <Captured at={s.feePayer.balanceAt} what="Read with a balance call on the native asset contract" />
          <ActionButton kind="secondary" label="Read balance again" onClick={refresh} state={a.state} onRetry={a.retry} />
        </>
      )}
    </Panel>
  );
}
