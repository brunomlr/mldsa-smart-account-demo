// App-level building blocks composed from shadcn components.
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircleIcon, CheckCircle2Icon, ChevronRightIcon, ExternalLinkIcon, InfoIcon, ShieldAlertIcon, ShieldCheckIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Empty as EmptyRoot, EmptyDescription } from '@/components/ui/empty';
import { Spinner } from '@/components/ui/spinner';
import { describeError } from '../chain.ts';
import type { Field, RunError } from '../state.ts';
import { explorerAccount, explorerTx, when } from '../lib/format.ts';

// ---- Typography (shadcn typography recipes) -------------------------------------

export function Lede({ children }: { children: ReactNode }) {
  return <p className="text-lg leading-7 text-foreground">{children}</p>;
}

export function P({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('leading-7 text-muted-foreground', className)}>{children}</p>;
}

export function H3({ children }: { children: ReactNode }) {
  return <h3 className="mt-4 scroll-m-20 text-lg font-semibold tracking-tight">{children}</h3>;
}

export function List({ children, ordered = false, className }: { children: ReactNode; ordered?: boolean; className?: string }) {
  const Tag = ordered ? 'ol' : 'ul';
  return <Tag className={cn('ml-5 flex flex-col gap-2 leading-7 text-muted-foreground', ordered ? 'list-decimal' : 'list-disc', className)}>{children}</Tag>;
}

export function Note({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('text-sm text-muted-foreground', className)}>{children}</p>;
}

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn('font-mono text-[0.85em]', className)}>{children}</span>;
}

/** A highlighted remark in the explanation pane. */
export function Callout({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <Alert>
      <InfoIcon />
      {title && <AlertTitle>{title}</AlertTitle>}
      <AlertDescription className={title ? undefined : 'col-start-2 text-foreground'}>{children}</AlertDescription>
    </Alert>
  );
}

export function CodeBlock({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <pre className={cn('overflow-x-auto rounded-lg border bg-muted/50 p-4 font-mono text-xs leading-relaxed', className)}>
      <code>{children}</code>
    </pre>
  );
}

// ---- Scheme badges, links ---------------------------------------------------------

/** ML-DSA-65 (post-quantum) or Ed25519 (quantum-vulnerable), always with an icon and a label. */
export function SchemeChip({ scheme, children }: { scheme: 'pq' | 'ed' | 'neutral'; children?: ReactNode }) {
  if (scheme === 'pq') return <Badge variant="secondary"><ShieldCheckIcon />{children ?? 'ML-DSA-65 · post-quantum'}</Badge>;
  if (scheme === 'ed') return <Badge variant="destructive"><ShieldAlertIcon />{children ?? 'Ed25519 · quantum-vulnerable'}</Badge>;
  return <Badge variant="outline">{children}</Badge>;
}

export function ExtLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className={cn('inline-flex max-w-full items-baseline gap-1 font-medium underline underline-offset-4 hover:text-primary', className)}>
      {children}
      <ExternalLinkIcon className="size-3 shrink-0 self-center" aria-hidden="true" />
    </a>
  );
}

export function TxLink({ hash }: { hash: string }) {
  return <ExtLink href={explorerTx(hash)}><Mono className="break-all">{hash}</Mono></ExtLink>;
}

export function AddrLink({ address }: { address: string }) {
  return <ExtLink href={explorerAccount(address)}><Mono className="break-all">{address}</Mono></ExtLink>;
}

// ---- Data lists ---------------------------------------------------------------------

export function DataList({ children, className }: { children: ReactNode; className?: string }) {
  return <dl className={cn('divide-y text-sm', className)}>{children}</dl>;
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 py-2 first:pt-0 last:pb-0 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-muted-foreground [overflow-wrap:anywhere]">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

/** Values a pipeline stage produced. */
export function Fields({ fields }: { fields: Field[] }) {
  return (
    <DataList>
      {fields.map((f, i) => (
        <Row key={i} label={f.label}>
          <span className="flex items-baseline gap-1.5">
            {f.status === 'ok' && <CheckCircle2Icon className="size-3.5 shrink-0 self-center text-primary" aria-label="matches" />}
            {f.status === 'bad' && <AlertCircleIcon className="size-3.5 shrink-0 self-center text-destructive" aria-label="does not match" />}
            <span className={f.mono ? 'font-mono text-xs break-all' : undefined}>{f.value}</span>
          </span>
        </Row>
      ))}
    </DataList>
  );
}

/** A collapsible block of long bytes or text. */
export function Reveal({ label, children, defaultOpen = false }: { label: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <Collapsible defaultOpen={defaultOpen} className="mt-1">
      <CollapsibleTrigger render={<Button variant="link" size="xs" className="h-auto px-0 text-muted-foreground" />} className="group/reveal">
        <ChevronRightIcon className="transition-transform group-data-[panel-open]/reveal:rotate-90" />
        {label}
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-1">{children}</CollapsibleContent>
    </Collapsible>
  );
}

// ---- Cards and states ------------------------------------------------------------

export function Panel({ title, sub, children, aside, className }: { title: string; sub?: ReactNode; children: ReactNode; aside?: ReactNode; className?: string }) {
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {sub && <CardDescription>{sub}</CardDescription>}
        {aside && <CardAction>{aside}</CardAction>}
      </CardHeader>
      <CardContent className="flex min-w-0 flex-col gap-4">{children}</CardContent>
    </Card>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <EmptyRoot className="flex-none border border-dashed bg-card p-6 md:p-8">
      <EmptyDescription>{children}</EmptyDescription>
    </EmptyRoot>
  );
}

export function Captured({ at, what = 'Captured from testnet' }: { at: string; what?: string }) {
  return <span>{what} {when(at)}, in this browser.</span>;
}

/** "✓ Done" line shown once a step's action has completed. */
export function Done({ label, children }: { label: ReactNode; children?: ReactNode }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
      <Badge variant="outline"><CheckCircle2Icon className="text-primary" />{label}</Badge>
      {children}
    </p>
  );
}

export function ErrorBox({ error, onRetry, retryLabel = 'Retry', eventsOpen = false }: { error: RunError; onRetry?: () => void; retryLabel?: string; eventsOpen?: boolean }) {
  return (
    <Alert variant="destructive" className="min-w-0">
      <AlertCircleIcon />
      <AlertTitle className="break-words">{error.message}</AlertTitle>
      <AlertDescription className="col-start-2 flex min-w-0 flex-col gap-3">
        {error.hostError && <CodeBlock className="whitespace-pre-wrap break-all text-foreground">{error.hostError}</CodeBlock>}
        {error.events && error.events.length > 0 && (
          <Reveal defaultOpen={eventsOpen} label={`${error.events.length} error event${error.events.length === 1 ? '' : 's'} from the host`}>
            <ol className="ml-5 flex list-decimal flex-col gap-1.5 font-mono text-xs break-all text-foreground">
              {error.events.map((e, i) => <li key={i}>{e}</li>)}
            </ol>
          </Reveal>
        )}
        {onRetry && <Button variant="outline" size="sm" className="self-start" onClick={onRetry}>{retryLabel}</Button>}
      </AlertDescription>
    </Alert>
  );
}

// ---- Actions -----------------------------------------------------------------------

export type ActionState =
  | { status: 'idle' }
  | { status: 'running'; progress: string }
  | { status: 'error'; error: RunError };

/**
 * Runs one network action with visible progress, a readable error and a retry
 * that repeats the same action.
 */
export function useAction() {
  const [state, setState] = useState<ActionState>({ status: 'idle' });
  const last = useRef<((progress: (p: string) => void) => Promise<void>) | null>(null);
  const run = useCallback(async (fn: (progress: (p: string) => void) => Promise<void>, first = 'Working') => {
    last.current = fn;
    setState({ status: 'running', progress: first });
    try {
      await fn((p) => setState({ status: 'running', progress: p }));
      setState({ status: 'idle' });
    } catch (e) {
      setState({ status: 'error', error: describeError(e) });
    }
  }, []);
  const retry = useCallback(() => {
    if (last.current) void run(last.current);
  }, [run]);
  return { state, run, retry, busy: state.status === 'running' };
}

export function ActionButton({
  label, onClick, state, disabled, onRetry, kind = 'primary', type = 'button',
}: {
  label: string;
  onClick?: () => void;
  state: ActionState;
  disabled?: boolean;
  onRetry: () => void;
  kind?: 'primary' | 'secondary';
  type?: 'button' | 'submit';
}) {
  const running = state.status === 'running';
  return (
    <div className="flex w-full flex-col items-start gap-2">
      <Button type={type} size="lg" variant={kind === 'primary' ? 'default' : 'outline'} onClick={onClick} disabled={disabled || running} aria-busy={running}>
        {running && <Spinner data-icon="inline-start" />}
        {label}
      </Button>
      {running && <p className="text-sm text-muted-foreground" role="status">{state.progress} <Elapsed /></p>}
      {state.status === 'error' && <ErrorBox error={state.error} onRetry={onRetry} />}
    </div>
  );
}

/** Seconds since mount, updated once a second. */
export function Elapsed() {
  const [s, setS] = useState(0);
  useEffect(() => {
    const t0 = Date.now();
    const id = setInterval(() => setS(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, []);
  return <span className="font-mono text-xs tabular-nums">{s}s</span>;
}
