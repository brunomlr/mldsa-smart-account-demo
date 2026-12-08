import type { StageName } from '@mldsa-demo/core';
import { STAGE_ORDER } from '../chain.ts';
import type { RunRecord, StageRecord } from '../state.ts';
import { JsonTree } from './JsonTree.tsx';
import { CheckIcon, XIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Item, ItemContent, ItemDescription, ItemFooter, ItemMedia, ItemTitle, ItemActions } from '@/components/ui/item';
import { Spinner } from '@/components/ui/spinner';
import { ErrorBox, Fields } from './common.tsx';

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
  const hasBody = !!rec && (rec.fields.length > 0 || rec.json !== undefined);
  return (
    <Item
      render={<li />}
      variant={status === 'pending' ? 'default' : 'outline'}
      aria-current={status === 'running' ? 'step' : undefined}
      className={cn(
        'items-start bg-card transition-colors',
        status === 'pending' && 'border border-dashed bg-transparent opacity-70',
        status === 'running' && 'border-primary ring-3 ring-primary/10',
        status === 'error' && 'border-destructive/50 bg-destructive/5',
      )}
    >
      <ItemMedia>
        <span
          aria-hidden="true"
          className={cn(
            'flex size-6 items-center justify-center rounded-full border font-mono text-xs tabular-nums text-muted-foreground',
            status === 'running' && 'border-primary bg-primary text-primary-foreground',
            status === 'done' && 'border-foreground bg-foreground text-background',
            status === 'error' && 'border-destructive bg-destructive text-white',
          )}
        >
          {n}
        </span>
      </ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle>{rec?.title ?? STAGE_TITLE[name]}</ItemTitle>
        <ItemDescription className="line-clamp-none">{DESCRIPTIONS[name]}</ItemDescription>
      </ItemContent>
      <ItemActions>
        {status === 'pending' && <Badge variant="outline" className="text-muted-foreground">not run</Badge>}
        {status === 'running' && <Badge variant="secondary"><Spinner />running</Badge>}
        {status === 'done' && <Badge variant="secondary" className="font-mono tabular-nums"><CheckIcon />{rec?.ms !== undefined ? `${rec.ms.toLocaleString('en-US')} ms` : 'done'}</Badge>}
        {status === 'error' && <Badge variant="destructive"><XIcon />failed here</Badge>}
      </ItemActions>
      {hasBody && (
        <ItemFooter className="flex-col items-stretch gap-3 pl-8.5">
          {rec.fields.length > 0 && <Fields fields={rec.fields} />}
          {rec.json !== undefined && <JsonTree value={rec.json} label={rec.jsonLabel ?? 'XDR as JSON'} open={0} />}
        </ItemFooter>
      )}
    </Item>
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
    <div className="flex flex-col gap-3">
      <ol className="flex flex-col gap-2">
        {items.map((it, i) => <StageItem key={i} n={i + 1} name={it.name} rec={it.rec} />)}
      </ol>
      {showError && run?.error && <ErrorBox error={run.error} />}
    </div>
  );
}
