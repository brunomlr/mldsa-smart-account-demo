import verifierSource from '../../../contracts/mldsa-verifier/src/lib.rs?raw';
import { deploySmartAccount, getContextRule, mldsaFingerprint, transferFromClassic, xlmBalance } from '../core.ts';
import { DEPLOYMENT, accountWasmHash, keysFor, mldsaSignerFor, ruleRecord, server, txRecord, verifierName } from '../chain.ts';
import { type AccountRecord, type RuleRecord, update, useDemo } from '../state.ts';
import { hex, when, xlm } from '../lib/format.ts';
import { JsonTree } from '../components/JsonTree.tsx';
import { CheckCircle2Icon, TriangleAlertIcon } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  ActionButton, AddrLink, Captured, CodeBlock, DataList, Done, Empty, H3, Lede, Mono, P, Panel, Row, SchemeChip, useAction,
} from '../components/common.tsx';
import { TxSummary } from '../components/TxView.tsx';
import { CodeView } from '../components/CodeView.tsx';

export const FUND_AMOUNT = 100n * 10_000_000n;

// ---- 4. Deploy the account -----------------------------------------------------

export function DeployLeft() {
  const s = useDemo();
  const a = useAction();
  const deploy = () =>
    a.run(async (progress) => {
      const k = keysFor(s.phrase!);
      const signer = mldsaSignerFor(s.phrase!);
      let contractId = s.mldsa?.contractId;
      if (!contractId) {
        progress('Simulating and submitting createCustomContract (constructor runs on chain)');
        const { contractId: id, landed } = await deploySmartAccount(server, k.feePayer, accountWasmHash(), [signer.signer]);
        contractId = id;
        const rec: AccountRecord = { contractId: id, deploy: txRecord(landed), rule: null, funding: null, balance: null };
        update((st) => ({ ...st, mldsa: rec }));
      }
      progress('Reading the rule back with get_context_rule(0)');
      const rule = ruleRecord(await getContextRule(server, k.feePayer.publicKey(), contractId));
      update((st) => ({ ...st, mldsa: st.mldsa && { ...st.mldsa, rule } }));
    }, 'Deploying');
  return (
    <>
      <Lede>A smart account is a contract instance. The network calls its <code>__check_auth</code> whenever a transaction asks the account to authorize something.</Lede>
      <P>The OpenZeppelin account keeps context rules. Each rule lists signers and optional policies. With no policies, every signer in the rule must sign. A signer of type <code>External</code> is a pair: a verifier contract address and key data.</P>
      <P>The account caps key data at 256 bytes, and an ML-DSA-65 public key is 1,952 bytes. So the account stores the 32-byte SHA-256 fingerprint of the key. Every signature carries the full key, and the verifier checks it against the fingerprint before it calls <code>verify_sig_ml_dsa_65</code>.</P>
      <P>Deploying runs one <code>createCustomContract</code> host function. It instantiates the uploaded account program and runs its constructor with one rule, named <code>default</code>, holding one signer:</P>
      <CodeBlock>{`External(\n  ${DEPLOYMENT.mldsaVerifier},   // ML-DSA verifier\n  ${s.phrase ? hex(mldsaFingerprint(keysFor(s.phrase).mldsa.publicKey)) : '<sha256 of your public key>'}\n)`}</CodeBlock>
      {s.mldsa?.rule ? (
        <Done label="Deployed">and read back {when(s.mldsa.rule.capturedAt)}.</Done>
      ) : (
        <ActionButton label={s.mldsa ? 'Read the rule back' : 'Deploy account'} onClick={deploy} state={a.state} onRetry={a.retry} />
      )}
      <H3>Verifier source</H3>
      <P>This is the source of the ML-DSA verifier the account calls, loaded from <code>contracts/mldsa-verifier/src/lib.rs</code> when this page was built. It has no storage, no admin and no upgrade path. It is demo code and has not been audited.</P>
      <CodeBlock className="max-h-[32rem] overflow-y-auto">{verifierSource}</CodeBlock>
      <CodeView step={4} />
    </>
  );
}

export function RuleView({ rule, title = 'Signer entry, read back from the ledger' }: { rule: RuleRecord; title?: string }) {
  const s = useDemo();
  const fp = s.phrase ? hex(mldsaFingerprint(keysFor(s.phrase).mldsa.publicKey)) : null;
  const edKey = s.phrase ? hex(keysFor(s.phrase).ed25519Signer.rawPublicKey()) : null;
  return (
    <Panel title={title} sub={<Captured at={rule.capturedAt} what={`get_context_rule(${rule.id}) read`} />}>
      <DataList>
        <Row label="Rule">{rule.id} <Mono>"{rule.name}"</Mono>, context {rule.contextType}, policies {rule.policies.length ? rule.policies.join(', ') : 'none'}</Row>
      </DataList>
      <Table>
        <TableHeader>
          <TableRow><TableHead>Signer</TableHead><TableHead>Key data</TableHead></TableRow>
        </TableHeader>
        <TableBody className="[&_td]:align-top [&_td]:whitespace-normal">
          {rule.signers.map((sg, i) => {
            const isMl = sg.verifier === DEPLOYMENT.mldsaVerifier;
            const matches = sg.keyDataHex === fp;
            return (
              <TableRow key={i}>
                <TableCell className="w-1/2">
                  <div className="flex flex-col items-start gap-1.5">
                    <span><Mono>{sg.kind}</Mono> · {verifierName(sg.verifier)}</span>
                    <Mono className="text-xs break-all text-muted-foreground">{sg.verifier}</Mono>
                    {isMl ? <SchemeChip scheme="pq" /> : <SchemeChip scheme="ed" />}
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex flex-col gap-1">
                    <Mono className="text-xs break-all">{sg.keyDataHex}</Mono>
                    <span className="text-xs text-muted-foreground">{(sg.keyDataHex?.length ?? 0) / 2} bytes</span>
                    {isMl && fp && (
                      <span className="flex items-center gap-1.5 text-xs">
                        {matches ? <CheckCircle2Icon className="size-3.5 text-primary" /> : <TriangleAlertIcon className="size-3.5 text-destructive" />}
                        {matches ? 'Equals sha256 of your ML-DSA public key' : 'Does not match your key'}
                      </span>
                    )}
                    {!isMl && edKey && sg.keyDataHex === edKey && <span className="text-xs">Your Ed25519 signer public key</span>}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <JsonTree value={rule.raw} label="ContextRule (ScVal as JSON)" open={0} />
    </Panel>
  );
}

export function DeployRight() {
  const s = useDemo();
  if (!s.mldsa) return <Empty>The account's C-address, the deploy transaction and the signer entry read back from the ledger appear here after you deploy.</Empty>;
  return (
    <>
      <Panel title="Smart account" aside={<SchemeChip scheme="pq">Signer · ML-DSA-65</SchemeChip>}>
        <DataList>
          <Row label="C-address"><AddrLink address={s.mldsa.contractId} /></Row>
          <Row label="Program (wasm hash)"><Mono className="break-all">{DEPLOYMENT.accountWasm}</Mono></Row>
        </DataList>
      </Panel>
      <Panel title="Deploy transaction" sub={<Captured at={s.mldsa.deploy.capturedAt} />}>
        <TxSummary tx={s.mldsa.deploy} />
      </Panel>
      {s.mldsa.rule ? <RuleView rule={s.mldsa.rule} /> : <Empty>The signer entry appears here once get_context_rule(0) has been read.</Empty>}
    </>
  );
}

// ---- 5. Fund the account -------------------------------------------------------

export function FundAccountLeft() {
  const s = useDemo();
  const a = useAction();
  const fund = () =>
    a.run(async (progress) => {
      const k = keysFor(s.phrase!);
      const id = s.mldsa!.contractId;
      progress(`Sending ${xlm(FUND_AMOUNT)} from the fee payer through the native asset contract`);
      const landed = await transferFromClassic(server, k.feePayer, id, FUND_AMOUNT);
      const funding = txRecord(landed);
      update((st) => ({ ...st, mldsa: st.mldsa && { ...st.mldsa, funding } }));
      progress('Reading the account balance');
      const bal = await xlmBalance(server, k.feePayer.publicKey(), id);
      update((st) => ({ ...st, mldsa: st.mldsa && { ...st.mldsa, balance: { stroops: bal.toString(), capturedAt: new Date().toISOString() } } }));
    }, 'Funding');
  return (
    <>
      <Lede>The smart account holds its own XLM.</Lede>
      <P>Native XLM is available to contracts through the Stellar Asset Contract (SAC). The SAC keeps a <code>Balance(C…)</code> contract data entry for each contract address. The fee payer sends {xlm(FUND_AMOUNT)} with the SAC's <code>transfer</code>. Its envelope signature authorizes this, because the money leaves the fee payer's own G-account.</P>
      {s.mldsa?.funding ? (
        <Done label="Funded">{when(s.mldsa.funding.capturedAt)}.</Done>
      ) : (
        <ActionButton label={`Send ${xlm(FUND_AMOUNT)} to the account`} onClick={fund} state={a.state} onRetry={a.retry} />
      )}
      <CodeView step={5} />
    </>
  );
}

export function FundAccountRight() {
  const s = useDemo();
  const a = useAction();
  if (!s.mldsa?.funding) return <Empty>The account's balance and the funding transaction appear here after you fund it.</Empty>;
  const refresh = () =>
    a.run(async () => {
      const bal = await xlmBalance(server, keysFor(s.phrase!).feePayer.publicKey(), s.mldsa!.contractId);
      update((st) => ({ ...st, mldsa: st.mldsa && { ...st.mldsa, balance: { stroops: bal.toString(), capturedAt: new Date().toISOString() } } }));
    }, 'Reading balance');
  return (
    <>
      <Panel title="Smart account balance">
        <DataList>
          <Row label="C-address"><AddrLink address={s.mldsa.contractId} /></Row>
          <Row label="Balance">{s.mldsa.balance ? <Mono>{xlm(s.mldsa.balance.stroops)}</Mono> : <span className="text-muted-foreground">Not read yet</span>}</Row>
        </DataList>
        {s.mldsa.balance && <Captured at={s.mldsa.balance.capturedAt} what="Read with balance() on the native asset contract" />}
        <ActionButton kind="secondary" label="Read balance again" onClick={refresh} state={a.state} onRetry={a.retry} />
      </Panel>
      <Panel title="Funding transaction" sub={<Captured at={s.mldsa.funding.capturedAt} />}>
        <TxSummary tx={s.mldsa.funding} />
      </Panel>
    </>
  );
}
