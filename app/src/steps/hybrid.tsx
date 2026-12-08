import { useState } from 'react';
import { getContextRule } from '../core.ts';
import { contractErrorName, keysFor, ruleRecord, server } from '../chain.ts';
import { type RunRecord, update, useDemo } from '../state.ts';
import { num, when } from '../lib/format.ts';
import { Pipeline } from '../components/Pipeline.tsx';
import { TxView } from '../components/TxView.tsx';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Card } from '@/components/ui/card';
import { Item, ItemContent, ItemDescription, ItemFooter, ItemMedia, ItemTitle } from '@/components/ui/item';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  ActionButton, AddrLink, Callout, Captured, DataList, Done, Empty, ErrorBox, ExtLink, H3, Lede, Mono, P, Panel, Row, SchemeChip, TxLink, useAction,
} from '../components/common.tsx';
import { CodeView } from '../components/CodeView.tsx';
import { RuleView } from './deploy-fund.tsx';
import { recordAddSigner, recordRejection, recordTransfer } from './run.ts';

const TEN_XLM = 10n * 10_000_000n;

// ---- 8. Not yet post-quantum, and the hybrid upgrade -----------------------------

function Task({ n, done, title, description, children }: { n: number; done: boolean; title: string; description: ReactNode; children: ReactNode }) {
  return (
    <Item render={<li />} variant="outline" className="items-start bg-card">
      <ItemMedia>
        <span aria-hidden="true" className={cn('flex size-6 items-center justify-center rounded-full border font-mono text-xs', done && 'border-foreground bg-foreground text-background')}>{n}</span>
      </ItemMedia>
      <ItemContent>
        <ItemTitle>{title}</ItemTitle>
        <ItemDescription className="line-clamp-none">{description}</ItemDescription>
      </ItemContent>
      <ItemFooter className="pl-8.5">{children}</ItemFooter>
    </Item>
  );
}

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
      <Lede>The smart account's own approval is now post-quantum, the first stage of Stellar's plan.</Lede>
      <Card size="sm" className="py-0">
        <Table>
          <TableHeader>
            <TableRow><TableHead>Part</TableHead><TableHead>Signed with</TableHead></TableRow>
          </TableHeader>
          <TableBody className="[&_td:first-child]:whitespace-normal">
            <TableRow><TableCell>Transaction envelope and fee payer</TableCell><TableCell><SchemeChip scheme="ed" /></TableCell></TableRow>
            <TableRow><TableCell>Validator votes and node-to-node overlay</TableCell><TableCell><SchemeChip scheme="ed" /></TableCell></TableRow>
            <TableRow><TableCell>Classic asset issuers (mint, clawback, freeze)</TableCell><TableCell><SchemeChip scheme="ed" /></TableCell></TableRow>
            <TableRow><TableCell>The smart account's authorization</TableCell><TableCell><SchemeChip scheme="pq" /></TableCell></TableRow>
          </TableBody>
        </Table>
      </Card>
      <P>On its own, this does not make Stellar post-quantum secure. It is the first of three stages in Stellar's quantum preparedness plan. Stage one is post-quantum signature verification for contract accounts (CAP-0087), which this demo uses and which is live on mainnet with Protocol 30. Stage two brings post-quantum signers to every classic account, keeping the same address and balance. Stage three retires Ed25519 for new transactions, timed to the threat and decided with the community. For current dates, see <ExtLink href="https://stellar.org/blog/foundation-news/stellars-quantum-preparedness-update">Stellar's quantum preparedness update</ExtLink>.</P>
      <H3>Why require both signatures</H3>
      <P>With no policies attached, the rule is an AND: every signer in it must sign, so an attacker has to forge both signatures. A quantum computer can forge Ed25519 but not ML-DSA. A bug in ML-DSA code or a classical attack on lattices can forge ML-DSA but not Ed25519. Each failure alone leaves the account safe. If the rule accepted either signature (an OR), the weaker scheme would decide the account's security. On a smart account the signers can also be replaced later without changing the address, so the account can move to another scheme if one weakens.</P>
      <H3>Add the signer</H3>
      <P>The account calls <code>require_auth</code> on itself inside <code>add_signer</code>, so adding a signer needs the current signer's approval. It goes through the same pipeline as a transfer, with the account's own address as the contract called.</P>
      {!account ? <Callout>Deploy the account in step 4 first.</Callout> : (
        <ol className="flex flex-col gap-2">
          <Task n={1} done={!!h.rule && h.rule.signers.length > 1} title="Add the Ed25519 signer" description={<><code>add_signer(0, External(Ed25519 verifier, your m/44'/148'/1' key))</code>, signed by ML-DSA.</>}>
            {h.rule && h.rule.signers.length > 1
              ? <Done label={<>Rule now has {h.rule.signers.length} signers</>}>(read {when(h.rule.capturedAt)}).</Done>
              : <ActionButton label="Add Ed25519 signer" onClick={doAdd} state={add.state} onRetry={add.retry} />}
          </Task>
          <Task n={2} done={!!h.rejected?.error} title="Try ML-DSA alone" description="With no policies, every signer in the rule must sign.">
            {h.rejected?.error
              ? <Done label="Rejected">{contractErrorName(h.rejected.error.events ?? []) ?? ''}.</Done>
              : <ActionButton kind="secondary" label="Simulate with ML-DSA only" onClick={doReject} state={reject.state} onRetry={reject.retry} disabled={!h.addSigner?.tx} />}
          </Task>
          <Task n={3} done={!!h.transfer?.tx} title="Send with both signatures" description="AuthPayload now carries two entries, sorted by Signer.">
            {h.transfer?.tx
              ? <Done label="Landed">in ledger {num(h.transfer.tx.ledger)}.</Done>
              : <ActionButton label="Sign with both and send" onClick={doSend} state={send.state} onRetry={send.retry} disabled={!h.rejected?.error} />}
          </Task>
        </ol>
      )}
      {(live ?? h.transfer ?? h.rejected ?? h.addSigner) && (
        <>
          <H3>Signing pipeline</H3>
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
      <Panel title="Smart account">
        <DataList>
          <Row label="C-address"><AddrLink address={s.mldsa.contractId} /></Row>
          <Row label="Signers">
            {(h.rule ?? s.mldsa.rule)?.signers.length ?? '?'}{' '}
            <span className="text-muted-foreground">{h.rule ? `after add_signer, read ${when(h.rule.capturedAt)}` : 'before the upgrade'}</span>
          </Row>
        </DataList>
      </Panel>
      {!h.addSigner && <Empty>The add_signer transaction, the rule with two signers, the rejected ML-DSA-only attempt and the hybrid transfer appear here as you run them.</Empty>}
      {h.addSigner?.tx && (
        <Panel title="add_signer transaction" sub={<Captured at={h.addSigner.tx.capturedAt} />}>
          <DataList>
            <Row label="Transaction"><TxLink hash={h.addSigner.tx.hash} /></Row>
            <Row label="Authorized by"><SchemeChip scheme="pq">ML-DSA-65 alone, the rule's only signer then</SchemeChip></Row>
            <Row label="Fee charged"><Mono>{num(Number(h.addSigner.tx.feeCharged))} stroops</Mono></Row>
          </DataList>
        </Panel>
      )}
      {s.mldsa.rule && h.rule && <RuleView rule={s.mldsa.rule} title="Rule before (step 4)" />}
      {h.rule && <RuleView rule={h.rule} title="Rule after add_signer" />}
      {h.rejected?.error && (
        <Panel title="Transfer signed by ML-DSA only" sub={<Captured at={h.rejected.startedAt} what="Simulated on testnet" />}>
          <P>{contractErrorName(h.rejected.error.events ?? []) ? <>The account failed with <code>{contractErrorName(h.rejected.error.events ?? [])}</code>: the rule's signers were not all present.</> : 'The account rejected the authorization.'}</P>
          <ErrorBox error={h.rejected.error} eventsOpen />
        </Panel>
      )}
      {h.transfer?.tx && <TxView tx={h.transfer.tx} title="Transfer signed by both" />}
    </>
  );
}
