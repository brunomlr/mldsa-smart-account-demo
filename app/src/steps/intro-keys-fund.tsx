import { useMemo } from 'react';
import { MLDSA_SEED_INFO, fundWithFriendbot, generatePhrase, mldsaFingerprint, mldsaSign, xlmBalance } from '../core.ts';
import { DEPLOYMENT, keysFor, server } from '../chain.ts';
import { useHealth, refreshHealth } from '../health.ts';
import { update, useDemo } from '../state.ts';
import { hex, hexPreview, num, when, xlm } from '../lib/format.ts';
import { KeySizes } from '../components/charts.tsx';
import { ActionButton, Icon, AddrLink, Captured, Empty, ErrorBox, Panel, Row, SchemeChip, useAction } from '../components/ui.tsx';
import { CodeView } from '../components/CodeView.tsx';

// ---- 1. Intro ------------------------------------------------------------------

export function IntroLeft() {
  return (
    <>
      <p className="lede">Every Stellar account today is controlled by an Ed25519 key. A large enough quantum computer could compute an Ed25519 private key from its public key, and public keys are on the ledger for anyone to read.</p>
      <p>ML-DSA (FIPS 204) is a signature scheme built on lattice problems, which quantum computers are not known to break. Protocol 30 added host functions that verify ML-DSA signatures inside Soroban contracts (CAP-0087). A smart account can use them to require an ML-DSA signature before it moves funds.</p>
      <p>In this walkthrough you create an ML-DSA-65 key, deploy an OpenZeppelin smart account whose only signer is that key, and send XLM from it. Each action is a real testnet transaction. The right pane shows what landed, decoded from XDR.</p>
      <h3>What the account is made of</h3>
      <ul className="plain">
        <li><strong>Smart account.</strong> The OpenZeppelin multisig account from <code>stellar-contracts</code> v0.9.0-rc.1, unmodified. Its <code>__check_auth</code> decides whether a call is authorized.</li>
        <li><strong>Verifier contract.</strong> A small contract that checks one signature scheme. The account stores a verifier address and a key for each signer and calls <code>verify</code> on that verifier.</li>
        <li><strong>ML-DSA verifier.</strong> Written for this demo. It calls the host function <code>verify_sig_ml_dsa_65</code>.</li>
      </ul>
      <div className="limits">
        <p className="limits-title">Limits</p>
        <ul className="plain">
          <li>Testnet only. The network is fixed in the code and cannot be changed from this page.</li>
          <li>The ML-DSA verifier is unaudited demo code.</li>
          <li>ML-DSA alone is the simplest setup. The recommended setup is hybrid, where ML-DSA and Ed25519 are both required. Step 8 upgrades the account to it.</li>
          <li>The way the 24-word phrase becomes an ML-DSA key is specific to this demo. No Stellar standard defines it.</li>
        </ul>
      </div>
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
        <dl className="rows">
          <Row label="ML-DSA-65 verifier"><AddrLink address={DEPLOYMENT.mldsaVerifier} /></Row>
          <Row label="Ed25519 verifier"><AddrLink address={DEPLOYMENT.ed25519Verifier} /></Row>
          <Row label="Account program (wasm hash)"><span className="mono break">{DEPLOYMENT.accountWasm}</span></Row>
          <Row label="Account source">{DEPLOYMENT.openzeppelin}</Row>
        </dl>
        {d.status === 'checking' && <p className="progress" role="status">Checking the ledger for these contracts</p>}
        {d.status === 'ok' && <p className="captured"><span className="done-tag"><Icon name="check" />All three found on the ledger</span> at ledger {num(d.ledger)}, checked {when(d.checkedAt)}.</p>}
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
      <p className="lede">One 24-word recovery phrase produces every key this demo uses.</p>
      <p>The phrase follows BIP-39: 24 words encode 256 bits of randomness plus an 8-bit checksum. A quantum computer running Grover's search could test keys faster, which halves the effective strength of a symmetric secret. 256 bits leave about 128 bits of security against that search.</p>
      {!s.phrase ? (
        <div className="action"><button type="button" className="btn primary" onClick={create}>Create keys</button></div>
      ) : (
        <>
          <ol className="phrase" aria-label="Recovery phrase">
            {s.phrase.split(' ').map((w, i) => <li key={i}><span className="mono dim">{i + 1}</span> {w}</li>)}
          </ol>
          <p className="note">Generated in this browser {s.keysCreatedAt ? when(s.keysCreatedAt) : ''}. It is stored unencrypted in localStorage so the page can sign without asking. Use it only on testnet. There is no import: a demo should never hold a real phrase.</p>
        </>
      )}
      <h3>From phrase to keys</h3>
      <table className="plain-table">
        <thead><tr><th>Key</th><th>Derivation</th><th>Used for</th></tr></thead>
        <tbody>
          <tr><td>Fee payer</td><td className="mono small">Ed25519, SEP-5 path m/44'/148'/0'</td><td>Pays fees and signs every transaction envelope</td></tr>
          <tr><td>ML-DSA-65 key</td><td className="mono small">seed = HKDF-SHA256(BIP-39 seed, salt = empty, info = "{MLDSA_SEED_INFO}"), 32 bytes</td><td>The smart account's signer</td></tr>
          <tr><td>Ed25519 signer</td><td className="mono small">Ed25519, SEP-5 path m/44'/148'/1'</td><td>The comparison account in step 7 and the hybrid upgrade in step 8</td></tr>
        </tbody>
      </table>
      <p className="callout">The phrase-to-ML-DSA step is specific to this demo. It is not a Stellar standard, and a wallet built on another derivation would produce a different ML-DSA key from the same words.</p>
      <p>The ML-DSA seed is 32 bytes, the same size as an Ed25519 seed. The 4,032-byte private key and the 1,952-byte public key are both recomputed from it.</p>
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
      <p className="onchain-none">Nothing on chain yet. These keys exist only in this browser.</p>
      <Panel title="Derived keys">
        <dl className="rows">
          <Row label="Fee payer (Ed25519)"><span className="mono break">{k.feePayer.publicKey()}</span></Row>
          <Row label="Ed25519 signer"><span className="mono break">{k.ed25519Signer.publicKey()}</span></Row>
          <Row label="ML-DSA-65 public key">
            <span className="mono">{num(k.mldsa.publicKey.length)} bytes</span> <span className="mono dim">{hexPreview(k.mldsa.publicKey, 12)}</span>
            <details className="hexdump"><summary>All {num(k.mldsa.publicKey.length)} bytes</summary><p className="mono break small">{hex(k.mldsa.publicKey)}</p></details>
          </Row>
          <Row label="Fingerprint, sha256(public key)"><span className="mono break">{hex(measured.fingerprint)}</span> <span className="dim">{measured.fingerprint.length} bytes. The account will store this.</span></Row>
        </dl>
      </Panel>
      <Panel title="Key and signature sizes, to scale" sub="Measured from these keys: lengths of the public keys and of one signature each made in this browser.">
        <KeySizes rows={[
          { name: 'Ed25519', scheme: 'ed', publicKey: k.feePayer.rawPublicKey().length, signature: measured.edSig },
          { name: 'ML-DSA-65', scheme: 'pq', publicKey: k.mldsa.publicKey.length, signature: measured.mldsaSig },
        ]} />
        <table className="legend-table">
          <thead><tr><th></th><th className="num">Ed25519</th><th className="num">ML-DSA-65</th></tr></thead>
          <tbody>
            <tr><td>Seed (what the phrase restores)</td><td className="num mono">32</td><td className="num mono">32</td></tr>
            <tr><td>Private key in memory</td><td className="num mono">32</td><td className="num mono">{num(k.mldsa.secretKey.length)}</td></tr>
            <tr><td>Public key</td><td className="num mono">{k.feePayer.rawPublicKey().length}</td><td className="num mono">{num(k.mldsa.publicKey.length)}</td></tr>
            <tr><td>Signature</td><td className="num mono">{measured.edSig}</td><td className="num mono">{num(measured.mldsaSig)}</td></tr>
          </tbody>
        </table>
        <p className="note">Bytes. <SchemeChip scheme="ed" /> <SchemeChip scheme="pq" /></p>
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
      <p className="lede">A smart account cannot submit a transaction by itself. Every transaction still needs a classic G-account.</p>
      <p>That account is the transaction source. It supplies the sequence number, a counter that prevents replays, pays the fee, and signs the envelope with Ed25519. The smart account's ML-DSA signature authorizes the contract call inside the envelope.</p>
      <p>Here the fee payer is the Ed25519 key at <code>m/44'/148'/0'</code>. Friendbot is the testnet faucet: it creates the account and sends it test XLM.</p>
      <p className="callout">A quantum attacker could forge this envelope signature and spend the fee payer's XLM. They could not move funds out of the smart account, which needs the ML-DSA signature. Keep fee-payer balances small.</p>
      {s.feePayer ? (
        <p className="done-line"><span className="done-tag"><Icon name="check" />Funded</span> {when(s.feePayer.fundedAt)}.</p>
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
      <dl className="rows">
        <Row label="G-address"><AddrLink address={k.feePayer.publicKey()} /></Row>
        <Row label="Balance">
          {s.feePayer ? <span className="mono">{xlm(s.feePayer.balance)}</span> : <span className="dim">The balance appears here once Friendbot funds the account.</span>}
        </Row>
      </dl>
      {s.feePayer && (
        <>
          <Captured at={s.feePayer.balanceAt} what="Read with a balance call on the native asset contract" />
          <ActionButton kind="secondary" label="Read balance again" onClick={refresh} state={a.state} onRetry={a.retry} />
        </>
      )}
    </Panel>
  );
}
