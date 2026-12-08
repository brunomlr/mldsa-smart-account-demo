import { useMemo, useState } from 'react';
import { deploySmartAccount, getContextRule, transferFromClassic } from '../core.ts';
import { accountWasmHash, ed25519SignerFor, keysFor, ruleRecord, server, txRecord } from '../chain.ts';
import { type RunRecord, type TxRecord, update, useDemo } from '../state.ts';
import { decodeAnatomy } from '../lib/anatomy.ts';
import { num, when, xlm } from '../lib/format.ts';
import { AnatomyBar, CompareBars, FeeSplit } from '../components/charts.tsx';
import { Pipeline } from '../components/Pipeline.tsx';
import { RentList, TxSummary } from '../components/TxView.tsx';
import { ActionButton, Icon, AddrLink, Captured, Empty, Panel, Row, SchemeChip, useAction } from '../components/ui.tsx';
import { CodeView } from '../components/CodeView.tsx';
import { FUND_AMOUNT } from './deploy-fund.tsx';
import { recordTransfer } from './run.ts';

/** The first landed ML-DSA-only transfer: the one compared with the baseline. */
export function firstMldsaTransfer(transfers: RunRecord[]): RunRecord | undefined {
  return transfers.find((r) => r.tx && r.signers.length === 1 && r.signers[0] === 'ml-dsa-65');
}

export function CompareLeft() {
  const s = useDemo();
  const a = useAction();
  const [live, setLive] = useState<RunRecord | null>(null);
  const ref = firstMldsaTransfer(s.transfers);

  const go = () =>
    a.run(async (progress) => {
      const phrase = s.phrase!;
      const k = keysFor(phrase);
      const ed = ed25519SignerFor(phrase);
      let base = s.baseline;
      if (!base) {
        progress('Deploying the same account program with an Ed25519 signer');
        const { contractId, landed } = await deploySmartAccount(server, k.feePayer, accountWasmHash(), [ed.signer]);
        base = { contractId, deploy: txRecord(landed), rule: null, funding: null, balance: null, transfer: null };
        const b = base;
        update((st) => ({ ...st, baseline: b }));
      }
      const id = base.contractId;
      if (!base.rule) {
        progress('Reading the rule back with get_context_rule(0)');
        const rule = ruleRecord(await getContextRule(server, k.feePayer.publicKey(), id));
        update((st) => ({ ...st, baseline: st.baseline && { ...st.baseline, rule } }));
      }
      if (!base.funding) {
        progress(`Funding it with ${xlm(FUND_AMOUNT)}`);
        const funding = txRecord(await transferFromClassic(server, k.feePayer, id, FUND_AMOUNT));
        update((st) => ({ ...st, baseline: st.baseline && { ...st.baseline, funding } }));
      }
      progress('Running the same signing pipeline with the Ed25519 signer');
      const run = await recordTransfer({
        phrase, account: id, destination: ref?.destination ?? k.feePayer.publicKey(),
        stroops: BigInt(ref?.amount ?? 10n * 10_000_000n), schemes: ['ed25519'], onRun: setLive,
      });
      update((st) => ({ ...st, baseline: st.baseline && { ...st.baseline, transfer: run } }));
    }, 'Starting');

  const shown = live ?? s.baseline?.transfer ?? null;
  return (
    <>
      <p className="lede">The same account program, with an Ed25519 signer in place of ML-DSA. Then the same transfer.</p>
      <p>The account code, the rule and the pipeline are identical. Only the signer differs: <code>External(Ed25519 verifier, 32-byte public key)</code>, the OpenZeppelin example verifier. Its <code>sig_data</code> is the bare 64-byte signature, and the key fits in the account's storage, so nothing extra travels with the transaction.</p>
      {!ref && <p className="callout">Send a transfer in step 6 first. The comparison uses that transaction.</p>}
      {s.baseline?.transfer?.tx ? (
        <p className="done-line"><span className="done-tag"><Icon name="check" />Done</span> {when(s.baseline.transfer.tx.capturedAt)}.</p>
      ) : (
        <ActionButton label="Deploy the Ed25519 account and repeat the transfer" onClick={go} state={a.state} onRetry={a.retry} disabled={!ref} />
      )}
      <h3>Rent</h3>
      <p>Rent pays for the lifetime (TTL) of ledger entries. It shows up in the first transfer from every new account, for both signer types.</p>
      <p>On each authorization the OpenZeppelin account reads its <code>SignerData</code> and <code>ContextRuleData</code> entries and extends them to 30 days when less than 29 days remain. A new account starts with the network's minimum lifetime, so its first transfer pays for that extension. A transfer within the next day pays rent only for its new nonce entry. The entry list under each fee split shows exactly what the rent paid for.</p>
      <p>So the comparison bars leave rent out, and the fee split shows it separately. To see rent drop on the ML-DSA account, send a second transfer in step 6.</p>
      {shown && (
        <details className="sub-pipeline" open={!!live}>
          <summary>Signing pipeline of the Ed25519 transfer</summary>
          <Pipeline run={shown} showError={false} />
        </details>
      )}
      <CodeView step={7} />
    </>
  );
}

const feeWithoutRent = (t: TxRecord) => (t.fee ? Number(BigInt(t.fee.total) - BigInt(t.fee.rent)) : Number(t.feeCharged));

export function CompareRight() {
  const s = useDemo();
  const ml = firstMldsaTransfer(s.transfers)?.tx;
  const ed = s.baseline?.transfer?.tx;
  const later = s.transfers.filter((r) => r.tx && r.tx !== ml && r.signers.length === 1).at(-1)?.tx;
  const anat = useMemo(() => (ml && ed ? [decodeAnatomy(ml.envelopeXdr), decodeAnatomy(ed.envelopeXdr)] : null), [ml, ed]);
  if (!s.baseline) return <Empty>Side-by-side bars for envelope size, CPU instructions and fee appear here, taken from your ML-DSA transfer and the Ed25519 transfer once both have landed.</Empty>;
  return (
    <>
      <Panel title="Ed25519 account" aside={<SchemeChip scheme="ed">Signer · Ed25519</SchemeChip>}>
        <dl className="rows">
          <Row label="C-address"><AddrLink address={s.baseline.contractId} /></Row>
          <Row label="Deploy transaction"><span className="mono">{s.baseline.deploy.hash.slice(0, 16)}…</span></Row>
        </dl>
      </Panel>
      {ml && ed && anat ? (
        <>
          <Panel title="ML-DSA-65 compared with Ed25519" sub="Two real transfers: your first ML-DSA transfer and the Ed25519 transfer. Fee without rent; rent is in the fee split below.">
            <CompareBars
              aLabel="ML-DSA-65"
              bLabel="Ed25519"
              measures={[
                { title: 'Envelope size', unit: 'bytes', a: ml.envelopeBytes, b: ed.envelopeBytes },
                { title: 'CPU instructions', unit: ml.cpu && ed.cpu && ml.cpu.source === ed.cpu.source ? ml.cpu.source : 'see sources below', a: ml.cpu?.instructions ?? 0, b: ed.cpu?.instructions ?? 0 },
                { title: 'Fee without rent', unit: 'stroops', a: feeWithoutRent(ml), b: feeWithoutRent(ed) },
              ]}
            />
            <dl className="rows">
              <Row label="ML-DSA transfer"><span className="mono">{ml.hash.slice(0, 16)}…</span> <span className="dim">ledger {num(ml.ledger)}</span></Row>
              <Row label="Ed25519 transfer"><span className="mono">{ed.hash.slice(0, 16)}…</span> <span className="dim">ledger {num(ed.ledger)}</span></Row>
            </dl>
          </Panel>
          <Panel title="Fee split" sub="Rent is drawn hollow. It depends on which ledger entries were extended. The signature scheme does not change it.">
            {ml.fee && ed.fee && <FeeSplit rows={[{ label: 'ML-DSA-65, first transfer', fee: ml.fee }, { label: 'Ed25519, first transfer', fee: ed.fee }, ...(later?.fee ? [{ label: 'ML-DSA-65, later transfer', fee: later.fee }] : [])]} series={['s1', 's2', 's1']} />}
            <RentList tx={ml} title="What the rent paid for: ML-DSA-65, first transfer" />
            <RentList tx={ed} title="What the rent paid for: Ed25519, first transfer" />
            {later ? <RentList tx={later} title="What the rent paid for: ML-DSA-65, later transfer" /> : <p className="note">Send another transfer in step 6 to see the rent of a later transfer next to these.</p>}
          </Panel>
          <Panel title="Both envelopes, on one scale" sub="Decoded from each transaction's envelope XDR.">
            <p className="fig-title">ML-DSA-65 transfer</p>
            <AnatomyBar anatomy={anat[0]} scaleMax={Math.max(anat[0].total, anat[1].total)} />
            <p className="fig-title">Ed25519 transfer</p>
            <AnatomyBar anatomy={anat[1]} scaleMax={Math.max(anat[0].total, anat[1].total)} />
          </Panel>
          <Panel title="Ed25519 transfer" sub={<Captured at={ed.capturedAt} />}>
            <TxSummary tx={ed} />
          </Panel>
        </>
      ) : (
        <Empty>The comparison appears once the Ed25519 transfer has landed.</Empty>
      )}
    </>
  );
}
