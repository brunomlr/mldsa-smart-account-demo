import { useState } from 'react';
import { type SignerScheme, StrKey, xlmBalance } from '../core.ts';
import { keysFor, server } from '../chain.ts';
import { type DemoState, type RunRecord, addTransfer, update, useDemo } from '../state.ts';
import { parseXlm, when, xlm } from '../lib/format.ts';
import { Pipeline } from '../components/Pipeline.tsx';
import { TxView } from '../components/TxView.tsx';
import { ActionButton, Empty, useAction } from '../components/ui.tsx';
import { CodeView } from '../components/CodeView.tsx';
import { recordTransfer } from './run.ts';

export function accountSchemes(s: DemoState): SignerScheme[] {
  return s.hybrid.addSigner?.tx ? ['ml-dsa-65', 'ed25519'] : ['ml-dsa-65'];
}

export function TransferLeft() {
  const s = useDemo();
  const a = useAction();
  const feePayer = s.phrase ? keysFor(s.phrase).feePayer.publicKey() : '';
  const [dest, setDest] = useState(feePayer);
  const [amount, setAmount] = useState('10');
  const [live, setLive] = useState<RunRecord | null>(null);
  const schemes = accountSchemes(s);

  const destOk = StrKey.isValidEd25519PublicKey(dest.trim()) || StrKey.isValidContract(dest.trim());
  const stroops = parseXlm(amount);
  const invalid = !destOk ? 'Enter a G- or C-address.' : stroops === null ? 'Enter a positive amount with at most 7 decimals.' : dest.trim() === s.mldsa?.contractId ? 'The destination is the account itself.' : null;

  const send = () =>
    a.run(async (progress) => {
      const account = s.mldsa!.contractId;
      progress('Running the signing pipeline');
      const run = await recordTransfer({ phrase: s.phrase!, account, destination: dest.trim(), stroops: stroops!, schemes, onRun: setLive });
      addTransfer(run);
      progress('Reading the account balance');
      const bal = await xlmBalance(server, feePayer, account);
      update((st) => ({ ...st, mldsa: st.mldsa && { ...st.mldsa, balance: { stroops: bal.toString(), capturedAt: new Date().toISOString() } } }));
    }, 'Running the signing pipeline');

  const shown = live ?? s.transfers.at(-1) ?? null;
  return (
    <>
      <p className="lede">The smart account authorizes a transfer of its own XLM with an ML-DSA-65 signature.</p>
      <p>The SAC's <code>transfer(from, to, amount)</code> calls <code>require_auth</code> on <code>from</code>. Because <code>from</code> is a contract, the host does not check an Ed25519 signature. It looks for an authorization entry for that address and calls the account's <code>__check_auth</code> with the signature payload and the signature value from the entry. The account then calls <code>verify</code> on the verifier named in its rule.</p>
      {schemes.length > 1 && <p className="callout">This account now has two signers (step 8), so the pipeline signs with ML-DSA-65 and Ed25519.</p>}
      <form className="form" onSubmit={(e) => { e.preventDefault(); if (!invalid) void send(); }}>
        <label>
          <span>Destination</span>
          <input className="mono" value={dest} onChange={(e) => setDest(e.target.value)} spellCheck={false} autoComplete="off" aria-describedby="dest-help" />
          <small id="dest-help">Defaults to your fee payer, so the XLM stays in your demo.</small>
        </label>
        <label>
          <span>Amount (XLM)</span>
          <input className="mono" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" autoComplete="off" />
          {s.mldsa?.balance && <small>Account balance {xlm(s.mldsa.balance.stroops)}, read {when(s.mldsa.balance.capturedAt)}.</small>}
        </label>
        {invalid && <p className="field-error" role="alert">{invalid}</p>}
        <ActionButton label="Sign and send" onClick={() => { if (!invalid) void send(); }} state={a.state} onRetry={a.retry} disabled={!!invalid} />
      </form>
      <h3>Signing pipeline</h3>
      <p className="note">Each stage lights up when the library reports it, with the value it produced.{shown && !live ? ` Showing the run from ${when(shown.startedAt)}.` : ''}</p>
      <Pipeline run={shown} showError={false} />
      <CodeView step={6} />
    </>
  );
}

export function TransferRight() {
  const s = useDemo();
  const last = [...s.transfers].reverse().find((r) => r.tx);
  if (!last?.tx) return <Empty>The landed transfer appears here: its bytes drawn to scale, the fee split, CPU instructions, the ledger and a link to the explorer.</Empty>;
  return <TxView tx={last.tx} title={`Transfer of ${xlm(last.amount ?? '0')}`} />;
}
