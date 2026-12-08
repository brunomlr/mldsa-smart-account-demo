import { useState } from 'react';
import { getContextRule } from '../core.ts';
import { contractErrorName, keysFor, ruleRecord, server } from '../chain.ts';
import { type RunRecord, update, useDemo } from '../state.ts';
import { num, when } from '../lib/format.ts';
import { Pipeline } from '../components/Pipeline.tsx';
import { TxView } from '../components/TxView.tsx';
import { ActionButton, AddrLink, Captured, Empty, ErrorBox, Icon, Panel, Row, SchemeChip, useAction } from '../components/ui.tsx';
import { CodeView } from '../components/CodeView.tsx';
import { RuleView } from './deploy-fund.tsx';
import { recordAddSigner, recordRejection, recordTransfer } from './run.ts';

const TEN_XLM = 10n * 10_000_000n;

// ---- 8. Not yet post-quantum, and the hybrid upgrade -----------------------------

export function HybridLeft() {
  const s = useDemo();
  const add = useAction();
  const reject = useAction();
  const send = useAction();
  const [live, setLive] = useState<RunRecord | null>(null);
  const h = s.hybrid;
  const account = s.mldsa?.contractId;
  const feePayer = s.phrase ? keysFor(s.phrase).feePayer.publicKey() : '';

  const doAdd = () =>
    add.run(async (progress) => {
      if (!h.addSigner?.tx) {
        progress('add_signer through the signing pipeline, authorized by ML-DSA');
        const run = await recordAddSigner({ phrase: s.phrase!, account: account!, schemes: ['ml-dsa-65'], onRun: setLive });
        update((st) => ({ ...st, hybrid: { ...st.hybrid, addSigner: run } }));
      }
      progress('Reading the rule back with get_context_rule(0)');
      const rule = ruleRecord(await getContextRule(server, feePayer, account!));
      update((st) => ({ ...st, hybrid: { ...st.hybrid, rule } }));
    }, 'Starting');

  const doReject = () =>
    reject.run(async () => {
      const run = await recordRejection({ phrase: s.phrase!, account: account!, destination: feePayer, stroops: TEN_XLM, schemes: ['ml-dsa-65'], onRun: setLive });
      update((st) => ({ ...st, hybrid: { ...st.hybrid, rejected: run } }));
    }, 'Signing with ML-DSA only and simulating');

  const doSend = () =>
    send.run(async () => {
      const run = await recordTransfer({ phrase: s.phrase!, account: account!, destination: feePayer, stroops: TEN_XLM, schemes: ['ml-dsa-65', 'ed25519'], onRun: setLive });
      update((st) => ({ ...st, hybrid: { ...st.hybrid, transfer: run } }));
    }, 'Signing with ML-DSA-65 and Ed25519');

  return (
    <>
      <p className="lede">The smart account's own approval is now post-quantum. Several things around it are not.</p>
      <table className="plain-table">
        <thead><tr><th>Part</th><th>Signed with</th></tr></thead>
        <tbody>
          <tr><td>Transaction envelope and fee payer</td><td><SchemeChip scheme="ed" /></td></tr>
          <tr><td>Validator votes and node-to-node overlay</td><td><SchemeChip scheme="ed" /></td></tr>
          <tr><td>Classic asset issuers (mint, clawback, freeze)</td><td><SchemeChip scheme="ed" /></td></tr>
          <tr><td>The smart account's authorization</td><td><SchemeChip scheme="pq" /></td></tr>
        </tbody>
      </table>
      <p>CAP-0087 adds signature verification only. It states that it does not make Stellar post-quantum secure. Validator signatures need a separate consensus upgrade, which has no date yet. SDF targets post-quantum signers for classic accounts in Q1 2027, keeping the same address and balance.</p>
      <h3>Why hybrid is the recommended setup</h3>
      <p>ML-DSA alone falls if a bug in ML-DSA code or a classical attack on lattices appears. Ed25519 alone falls to a quantum computer. A rule that requires both survives either. On a smart account the signers can also be replaced later without changing the address, so the account can move to another scheme if one weakens.</p>
      <h3>Upgrade this account, live</h3>
      <p>The account calls <code>require_auth</code> on itself inside <code>add_signer</code>, so adding a signer needs the current signer's approval. It goes through the same pipeline as a transfer, with the account's own address as the contract called.</p>
      {!account ? <p className="callout">Deploy the account in step 4 first.</p> : (
        <ol className="tasks">
          <li className={h.rule && h.rule.signers.length > 1 ? 'task-done' : ''}>
            <p><strong>Add the Ed25519 signer.</strong> <code>add_signer(0, External(Ed25519 verifier, your m/44'/148'/1' key))</code>, signed by ML-DSA.</p>
            {h.rule && h.rule.signers.length > 1
              ? <p className="done-line"><span className="done-tag"><Icon name="check" />Rule now has {h.rule.signers.length} signers</span> (read {when(h.rule.capturedAt)}).</p>
              : <ActionButton label="Add Ed25519 signer" onClick={doAdd} state={add.state} onRetry={add.retry} />}
          </li>
          <li className={h.rejected?.error ? 'task-done' : ''}>
            <p><strong>Try a transfer signed by ML-DSA alone.</strong> With no policies, every signer in the rule must sign.</p>
            {h.rejected?.error
              ? <p className="done-line"><span className="done-tag"><Icon name="check" />Rejected</span> {contractErrorName(h.rejected.error.events ?? []) ?? ''}.</p>
              : <ActionButton kind="secondary" label="Simulate with ML-DSA only" onClick={doReject} state={reject.state} onRetry={reject.retry} disabled={!h.addSigner?.tx} />}
          </li>
          <li className={h.transfer?.tx ? 'task-done' : ''}>
            <p><strong>Send with both signatures.</strong> AuthPayload now carries two entries, sorted by Signer.</p>
            {h.transfer?.tx
              ? <p className="done-line"><span className="done-tag"><Icon name="check" />Landed</span> in ledger {num(h.transfer.tx.ledger)}.</p>
              : <ActionButton label="Sign with both and send" onClick={doSend} state={send.state} onRetry={send.retry} disabled={!h.rejected?.error} />}
          </li>
        </ol>
      )}
      {(live ?? h.transfer ?? h.rejected ?? h.addSigner) && (
        <>
          <h3>Signing pipeline, last run</h3>
          <Pipeline run={live ?? h.transfer ?? h.rejected ?? h.addSigner} showError={false} />
        </>
      )}
      <CodeView step={8} />
    </>
  );
}

export function HybridRight() {
  const s = useDemo();
  const h = s.hybrid;
  if (!s.mldsa) return <Empty>Deploy the account in step 4 first.</Empty>;
  return (
    <>
      <Panel title="Same account, same address">
        <dl className="rows">
          <Row label="C-address"><AddrLink address={s.mldsa.contractId} /></Row>
          <Row label="Signers">
            {(h.rule ?? s.mldsa.rule)?.signers.length ?? '?'}{' '}
            <span className="dim">{h.rule ? `after add_signer, read ${when(h.rule.capturedAt)}` : 'before the upgrade'}</span>
          </Row>
        </dl>
      </Panel>
      {!h.addSigner && <Empty>The add_signer transaction, the rule with two signers, the rejected ML-DSA-only attempt and the hybrid transfer appear here as you run them.</Empty>}
      {h.addSigner?.tx && (
        <Panel title="add_signer transaction" sub={<Captured at={h.addSigner.tx.capturedAt} />}>
          <dl className="rows">
            <Row label="Transaction"><a className="ext mono break" href={`https://stellar.expert/explorer/testnet/tx/${h.addSigner.tx.hash}`} target="_blank" rel="noreferrer noopener">{h.addSigner.tx.hash}<Icon name="ext" /></a></Row>
            <Row label="Authorized by"><SchemeChip scheme="pq">ML-DSA-65 alone, the rule's only signer then</SchemeChip></Row>
            <Row label="Fee charged"><span className="mono">{num(Number(h.addSigner.tx.feeCharged))} stroops</span></Row>
          </dl>
        </Panel>
      )}
      {s.mldsa.rule && h.rule && <RuleView rule={s.mldsa.rule} title="Rule before (read in step 4)" />}
      {h.rule && <RuleView rule={h.rule} title="Rule after add_signer" />}
      {h.rejected?.error && (
        <Panel title="ML-DSA alone: rejected" sub={<Captured at={h.rejected.startedAt} what="Simulated on testnet" />}>
          <p>{contractErrorName(h.rejected.error.events ?? []) ? <>The account failed with <code>{contractErrorName(h.rejected.error.events ?? [])}</code>: the rule's signers were not all present.</> : 'The account rejected the authorization.'}</p>
          <ErrorBox error={h.rejected.error} eventsOpen />
        </Panel>
      )}
      {h.transfer?.tx && <TxView tx={h.transfer.tx} title="Hybrid transfer, both signatures" />}
    </>
  );
}
