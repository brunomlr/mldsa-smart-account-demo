import type { StageName } from '@mldsa-demo/core';
import { STAGE_ORDER } from '../chain.ts';
import type { RunRecord, StageRecord } from '../state.ts';
import { JsonTree } from './JsonTree.tsx';
import { ErrorBox, Fields, Icon } from './ui.tsx';

const DESCRIPTIONS: Record<StageName, string> = {
  simulate: 'Build the transaction and simulate it. The host returns the SorobanAuthorizationEntry the account must sign.',
  payload: 'Set the expiry ledger. The host will pass __check_auth the SHA-256 of this entry\'s HashIdPreimage.',
  digest: 'The account digest binds the payload to this account and the context rule ids. Checked against the contract\'s own auth_digest.',
  sign: 'Each signer in the rule signs the 32-byte digest.',
  authPayload: 'The signatures go into AuthPayload, keyed by Signer in host sort order. It becomes the entry\'s signature value.',
  resimulate: 'Simulate again with the signed entry. __check_auth calls each verifier contract here.',
  envelope: 'The fee payer signs the whole envelope with its classic Ed25519 key.',
  submit: 'Send the transaction and poll until it is in a ledger.',
};

const STAGE_TITLE: Record<StageName, string> = {
  simulate: 'Authorization entry',
  payload: 'Host signature payload',
  digest: 'Account digest',
  sign: 'Signature',
  authPayload: 'AuthPayload',
  resimulate: 'Second simulation',
  envelope: 'Envelope signature',
  submit: 'Submission',
};

function StageItem({ n, rec, name }: { n: number; rec?: StageRecord; name: StageName }) {
  const status = rec?.status ?? 'pending';
  return (
    <li className={`stage stage-${status}`} aria-current={status === 'running' ? 'step' : undefined}>
      <div className="stage-head">
        <span className="stage-n mono" aria-hidden="true">{n}</span>
        <span className="stage-title">{rec?.title ?? STAGE_TITLE[name]}</span>
        <span className="stage-status">
          {status === 'pending' && 'not run'}
          {status === 'running' && 'running'}
          {status === 'done' && <><Icon name="check" />{rec?.ms !== undefined ? `${rec.ms.toLocaleString('en-US')} ms` : 'done'}</>}
          {status === 'error' && <><Icon name="x" />failed here</>}
        </span>
      </div>
      <p className="stage-desc">{DESCRIPTIONS[name]}</p>
      {rec && rec.fields.length > 0 && <Fields fields={rec.fields} />}
      {rec?.json !== undefined && <JsonTree value={rec.json} label={rec.jsonLabel ?? 'XDR as JSON'} open={0} />}
    </li>
  );
}

/** The signing pipeline. Stages light up as the library reports them. */
export function Pipeline({ run, stopAfter, showError = true }: { run: RunRecord | null; stopAfter?: StageName; showError?: boolean }) {
  const order = stopAfter ? STAGE_ORDER.slice(0, STAGE_ORDER.indexOf(stopAfter) + 1) : STAGE_ORDER;
  const seen = new Set(run?.stages.map((s) => s.stage));
  const items: { name: StageName; rec?: StageRecord }[] = [];
  for (const name of order) {
    const recs = run?.stages.filter((s) => s.stage === name) ?? [];
    if (recs.length) for (const rec of recs) items.push({ name, rec });
    else if (!seen.has(name)) items.push({ name });
  }
  return (
    <div className="pipeline">
      <ol className="stages">
        {items.map((it, i) => <StageItem key={i} n={i + 1} name={it.name} rec={it.rec} />)}
      </ol>
      {showError && run?.error && <ErrorBox error={run.error} />}
    </div>
  );
}
