import { useState } from 'react';
import { type SignerScheme, StrKey, xlmBalance } from '../core.ts';
import { keysFor, server } from '../chain.ts';
import { type DemoState, type RunRecord, addTransfer, update, useDemo } from '../state.ts';
import { parseXlm, when, xlm } from '../lib/format.ts';
import { Pipeline } from '../components/Pipeline.tsx';
import { TxView } from '../components/TxView.tsx';
import { Card, CardContent } from '@/components/ui/card';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ActionButton, Callout, Empty, H3, Lede, Note, P, useAction } from '../components/common.tsx';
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
      <Lede>The smart account authorizes a transfer of its own XLM with an ML-DSA-65 signature.</Lede>
      <P>The SAC's <code>transfer(from, to, amount)</code> calls <code>require_auth</code> on <code>from</code>. Because <code>from</code> is a contract, the host does not check an Ed25519 signature. It looks for an authorization entry for that address and calls the account's <code>__check_auth</code> with the signature payload and the signature value from the entry. The account then calls <code>verify</code> on the verifier named in its rule.</P>
      {schemes.length > 1 && <Callout>This account now has two signers (step 8), so the pipeline signs with ML-DSA-65 and Ed25519.</Callout>}
      <Card>
        <CardContent>
          <form onSubmit={(e) => { e.preventDefault(); if (!invalid) void send(); }}>
            <FieldGroup>
              <Field data-invalid={!destOk || undefined}>
                <FieldLabel htmlFor="dest">Destination</FieldLabel>
                <Input id="dest" className="font-mono text-xs" value={dest} onChange={(e) => setDest(e.target.value)} spellCheck={false} autoComplete="off" aria-invalid={!destOk || undefined} />
                <FieldDescription>Defaults to your fee payer, so the XLM stays in your demo.</FieldDescription>
              </Field>
              <Field data-invalid={stroops === null || undefined}>
                <FieldLabel htmlFor="amount">Amount (XLM)</FieldLabel>
                <Input id="amount" className="font-mono" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" autoComplete="off" aria-invalid={stroops === null || undefined} />
                {s.mldsa?.balance && <FieldDescription>Account balance {xlm(s.mldsa.balance.stroops)}, read {when(s.mldsa.balance.capturedAt)}.</FieldDescription>}
              </Field>
              {invalid && <FieldError>{invalid}</FieldError>}
              <ActionButton type="submit" label="Sign and send" state={a.state} onRetry={a.retry} disabled={!!invalid} />
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
      <H3>Signing pipeline</H3>
      <Note>Each stage lights up when the library reports it, with the value it produced.{shown && !live ? ` Showing the run from ${when(shown.startedAt)}.` : ''}</Note>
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
