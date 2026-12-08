import { type FC, type ReactNode, useEffect, useRef } from 'react';
import { type DemoState, resetAll, update, useDemo, useStorageError } from './state.ts';
import { refreshHealth, useHealth } from './health.ts';
import { CheckIcon, FlaskConicalIcon, TriangleAlertIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { ModeToggle } from './components/mode-toggle.tsx';
import { CodeBlock, ErrorBox, Mono, Note } from './components/common.tsx';
import { FundFeePayerLeft, FundFeePayerRight, IntroLeft, IntroRight, KeysLeft, KeysRight } from './steps/intro-keys-fund.tsx';
import { DeployLeft, DeployRight, FundAccountLeft, FundAccountRight } from './steps/deploy-fund.tsx';
import { TransferLeft, TransferRight } from './steps/transfer.tsx';
import { CompareLeft, CompareRight } from './steps/compare.tsx';
import { HybridLeft, HybridRight } from './steps/hybrid.tsx';

interface StepDef {
  title: string;
  Left: FC;
  Right: FC;
  /** True when the visitor has done what this step needs before moving on. */
  done: (s: DemoState) => boolean;
}

const STEPS: StepDef[] = [
  { title: 'Overview', Left: IntroLeft, Right: IntroRight, done: () => true },
  { title: 'Create keys', Left: KeysLeft, Right: KeysRight, done: (s) => !!s.phrase },
  { title: 'Fund the fee payer', Left: FundFeePayerLeft, Right: FundFeePayerRight, done: (s) => !!s.feePayer },
  { title: 'Deploy the account', Left: DeployLeft, Right: DeployRight, done: (s) => !!s.mldsa?.rule },
  { title: 'Fund the account', Left: FundAccountLeft, Right: FundAccountRight, done: (s) => !!s.mldsa?.funding },
  { title: 'Send XLM', Left: TransferLeft, Right: TransferRight, done: (s) => s.transfers.some((t) => t.tx) },
  { title: 'Compare with Ed25519', Left: CompareLeft, Right: CompareRight, done: (s) => !!s.baseline?.transfer?.tx },
  { title: 'Add an Ed25519 signer', Left: HybridLeft, Right: HybridRight, done: () => true },
];

function goTo(n: number) {
  update((s) => ({ ...s, step: n, maxStep: Math.max(s.maxStep, n) }));
}

function ResetControl() {
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="outline" size="sm" />}>Reset</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete everything from this browser?</AlertDialogTitle>
          <AlertDialogDescription>
            This deletes the recovery phrase, the keys and your progress. The testnet accounts stay on the ledger, but nothing here can sign for them again.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => { resetAll(); void refreshHealth(); }}>Delete everything</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function Notices() {
  const h = useHealth();
  const storageError = useStorageError();
  const items: ReactNode[] = [];
  if (h.deployment.status === 'missing') {
    items.push(
      <Alert key="missing" variant="destructive">
        <TriangleAlertIcon />
        <AlertTitle>The shared contracts in deployments/testnet.json are gone from testnet.</AlertTitle>
        <AlertDescription className="flex flex-col gap-3">
          <p>Testnet was probably reset. Missing: {h.deployment.missing.join(', ')}. Redeploy them from the repository, then rebuild this page:</p>
          <CodeBlock className="text-foreground">{'npm run build:contracts\nnpm run deploy\nnpm run build:app'}</CodeBlock>
          <Button variant="outline" size="sm" className="self-start" onClick={() => void refreshHealth()}>Check again</Button>
        </AlertDescription>
      </Alert>,
    );
  }
  if (h.deployment.status === 'error') {
    items.push(<ErrorBox key="error" error={h.deployment.error} onRetry={() => void refreshHealth()} retryLabel="Check again" />);
  }
  if (h.staleAccounts.length > 0) {
    items.push(
      <Alert key="stale" variant="destructive">
        <TriangleAlertIcon />
        <AlertTitle>Accounts from your earlier visit no longer exist on testnet.</AlertTitle>
        <AlertDescription><Mono className="break-all">{h.staleAccounts.join(', ')}</Mono>. Testnet was probably reset. Use Reset to start over.</AlertDescription>
      </Alert>,
    );
  }
  if (storageError) {
    items.push(
      <Alert key="storage" variant="destructive">
        <TriangleAlertIcon />
        <AlertTitle>This browser refused to save progress ({storageError}).</AlertTitle>
        <AlertDescription>The page works, but a reload starts over.</AlertDescription>
      </Alert>,
    );
  }
  if (!items.length) return null;
  return <div className="mx-auto flex max-w-[1480px] flex-col gap-3 px-4 pt-4 md:px-8">{items}</div>;
}

function StepNav({ step, s, reachable }: { step: number; s: DemoState; reachable: (n: number) => boolean }) {
  return (
    <nav aria-label="Steps" className="-mx-4 overflow-x-auto px-4 md:-mx-8 md:px-8">
      <ol className="flex min-w-max gap-1 border-b">
        {STEPS.map((d, i) => {
          const n = i + 1;
          const current = n === step;
          const completed = n > 1 && n < STEPS.length && d.done(s);
          return (
            <li key={n}>
              <button
                type="button"
                onClick={() => goTo(n)}
                disabled={!reachable(n)}
                aria-current={current ? 'step' : undefined}
                aria-label={`Step ${n}: ${d.title}${completed ? ', done' : ''}`}
                className={cn(
                  '-mb-px flex items-center gap-2 border-b-2 border-transparent px-3 py-2.5 text-sm whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50',
                  current && 'border-primary font-medium text-foreground',
                )}
              >
                <span
                  className={cn(
                    'flex size-5 shrink-0 items-center justify-center rounded-full border font-mono text-[0.7rem] tabular-nums',
                    current && 'border-primary bg-primary text-primary-foreground',
                    !current && completed && 'border-primary text-primary',
                  )}
                  aria-hidden="true"
                >
                  {completed && !current ? <CheckIcon className="size-3" /> : n}
                </span>
                <span className={cn(!current && 'hidden lg:inline')}>{d.title}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function App() {
  const s = useDemo();
  const step = Math.min(Math.max(s.step, 1), STEPS.length);
  const def = STEPS[step - 1];
  const headingRef = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);

  useEffect(() => {
    void refreshHealth();
  }, []);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    headingRef.current?.focus();
    window.scrollTo({ top: 0 });
  }, [step]);

  const canNext = step < STEPS.length && def.done(s);
  const reachable = (n: number) => n <= s.maxStep || (n === step + 1 && canNext);

  return (
    <div className="flex min-h-svh flex-col">
      <div role="note" className="border-b bg-muted/50">
        <div className="mx-auto flex max-w-[1480px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 md:px-8">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Badge variant="outline"><FlaskConicalIcon />Testnet only</Badge>
            Your recovery phrase and keys are stored unencrypted in this browser.
          </p>
          <div className="flex items-center gap-1">
            <ResetControl />
            <ModeToggle />
          </div>
        </div>
      </div>
      <header className="mx-auto w-full max-w-[1480px] px-4 pt-6 md:px-8 md:pt-8">
        <p className="text-sm text-muted-foreground">Stellar testnet · Soroban · OpenZeppelin smart account</p>
        <h1 className="mt-1 mb-5 scroll-m-20 text-2xl font-semibold tracking-tight text-balance md:text-3xl">An ML-DSA signer on a Stellar smart account</h1>
        <StepNav step={step} s={s} reachable={reachable} />
      </header>
      <Notices />
      <main className="mx-auto grid w-full max-w-[1480px] flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)]">
        <article className="flex min-w-0 flex-col gap-5 px-4 py-6 md:px-8 lg:max-w-3xl lg:self-start lg:py-8 lg:pr-10" aria-labelledby="step-title">
          <div className="flex flex-col gap-1">
            <p className="font-mono text-xs text-muted-foreground uppercase tabular-nums">Step {step} of {STEPS.length}</p>
            <h2 id="step-title" ref={headingRef} tabIndex={-1} className="scroll-m-20 text-2xl font-semibold tracking-tight outline-none">{def.title}</h2>
          </div>
          <def.Left />
          <Separator className="mt-2" />
          <nav className="flex flex-wrap justify-between gap-3" aria-label="Step navigation">
            <Button variant="ghost" size="lg" onClick={() => goTo(step - 1)} disabled={step === 1}>Back</Button>
            {step < STEPS.length && (
              <Button size="lg" onClick={() => goTo(step + 1)} disabled={!canNext}>Next: {STEPS[step].title}</Button>
            )}
          </nav>
          {!canNext && step < STEPS.length && <Note>Next unlocks when this step's action has completed.</Note>}
        </article>
        <aside aria-label="On-chain inspector" className="min-w-0 border-t bg-muted/40 lg:border-t-0 lg:border-l">
          <div className="flex min-w-0 flex-col gap-4 px-4 py-6 md:px-8 *:shrink-0 lg:sticky lg:top-0 lg:max-h-svh lg:overflow-y-auto lg:px-7 lg:py-8">
            <p className="font-mono text-xs text-muted-foreground uppercase">On chain · step {step}</p>
            <def.Right />
          </div>
        </aside>
      </main>
      <footer className="border-t">
        <div className="mx-auto flex max-w-[1480px] flex-col gap-1 px-4 py-6 text-xs text-muted-foreground md:px-8">
          <p><a className="font-medium text-foreground underline underline-offset-4" href="./docs.html">Draft docs page: a minimal ML-DSA account contract</a></p>
          <p>Testnet demo. The ML-DSA verifier is unaudited. The phrase-to-key derivation is specific to this demo. No analytics; this page talks only to soroban-testnet.stellar.org and friendbot.stellar.org.</p>
        </div>
      </footer>
    </div>
  );
}
