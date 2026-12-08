import { type FC, useEffect, useRef, useState } from 'react';
import { type DemoState, resetAll, update, useDemo, useStorageError } from './state.ts';
import { refreshHealth, useHealth } from './health.ts';
import { ErrorBox, Icon } from './components/ui.tsx';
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
  { title: 'Intro', Left: IntroLeft, Right: IntroRight, done: () => true },
  { title: 'Create keys', Left: KeysLeft, Right: KeysRight, done: (s) => !!s.phrase },
  { title: 'Fund the fee payer', Left: FundFeePayerLeft, Right: FundFeePayerRight, done: (s) => !!s.feePayer },
  { title: 'Deploy the account', Left: DeployLeft, Right: DeployRight, done: (s) => !!s.mldsa?.rule },
  { title: 'Fund the account', Left: FundAccountLeft, Right: FundAccountRight, done: (s) => !!s.mldsa?.funding },
  { title: 'Sign and send', Left: TransferLeft, Right: TransferRight, done: (s) => s.transfers.some((t) => t.tx) },
  { title: 'Compare with Ed25519', Left: CompareLeft, Right: CompareRight, done: (s) => !!s.baseline?.transfer?.tx },
  { title: 'Hybrid and what remains', Left: HybridLeft, Right: HybridRight, done: () => true },
];

function goTo(n: number) {
  update((s) => ({ ...s, step: n, maxStep: Math.max(s.maxStep, n) }));
}

function ResetControl() {
  const [confirm, setConfirm] = useState(false);
  if (!confirm) {
    return <button type="button" className="btn ghost small" onClick={() => setConfirm(true)}>Reset</button>;
  }
  return (
    <span className="reset-confirm">
      <span>Delete the phrase, keys and progress from this browser?</span>
      <button type="button" className="btn danger small" onClick={() => { resetAll(); setConfirm(false); void refreshHealth(); }}>Delete everything</button>
      <button type="button" className="btn ghost small" onClick={() => setConfirm(false)}>Cancel</button>
    </span>
  );
}

function Notices() {
  const h = useHealth();
  const storageError = useStorageError();
  return (
    <>
      {h.deployment.status === 'missing' && (
        <div className="notice bad" role="alert">
          <p><Icon name="warn" /><strong>The shared contracts in deployments/testnet.json are gone from testnet.</strong> Testnet was probably reset. Missing: {h.deployment.missing.join(', ')}.</p>
          <p>Redeploy them from the repository, then rebuild this page:</p>
          <pre className="code small">npm run build:contracts{'\n'}npm run deploy{'\n'}npm run build:app</pre>
          <button type="button" className="btn small" onClick={() => void refreshHealth()}>Check again</button>
        </div>
      )}
      {h.deployment.status === 'error' && (
        <div className="notice"><ErrorBox error={h.deployment.error} onRetry={() => void refreshHealth()} retryLabel="Check again" /></div>
      )}
      {h.staleAccounts.length > 0 && (
        <div className="notice bad" role="alert">
          <p><Icon name="warn" /><strong>Accounts from your earlier visit no longer exist on testnet:</strong> <span className="mono break">{h.staleAccounts.join(', ')}</span>. Testnet was probably reset. Use Reset to start over.</p>
        </div>
      )}
      {storageError && (
        <div className="notice bad" role="alert"><p><Icon name="warn" />This browser refused to save progress ({storageError}). The page works, but a reload starts over.</p></div>
      )}
    </>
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
    <>
      <div className="banner" role="note">
        <span><strong>Testnet only.</strong> Your recovery phrase and keys are stored unencrypted in this browser.</span>
        <ResetControl />
      </div>
      <header className="top">
        <p className="eyebrow">Stellar testnet · Soroban · OpenZeppelin smart account</p>
        <h1>An ML-DSA signer on a Stellar smart account</h1>
        <nav aria-label="Steps" className="rail-wrap">
          <ol className="rail">
            {STEPS.map((d, i) => {
              const n = i + 1;
              const state = n === step ? 'current' : n <= s.maxStep ? 'seen' : 'locked';
              const completed = n > 1 && n < STEPS.length && d.done(s);
              return (
                <li key={n} className={`rail-${state}`}>
                  <button type="button" onClick={() => goTo(n)} disabled={!reachable(n)} aria-current={n === step ? 'step' : undefined} aria-label={`Step ${n}: ${d.title}${completed ? ', done' : ''}`}>
                    <span className="rail-n mono">{completed ? <Icon name="check" /> : n}</span>
                    <span className="rail-t">{d.title}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      </header>
      <Notices />
      <main className="panes">
        <article className="left" aria-labelledby="step-title">
          <p className="step-eyebrow mono">Step {step} of {STEPS.length}</p>
          <h2 id="step-title" ref={headingRef} tabIndex={-1}>{def.title}</h2>
          <def.Left />
          <nav className="stepnav" aria-label="Step navigation">
            <button type="button" className="btn ghost" onClick={() => goTo(step - 1)} disabled={step === 1}>Back</button>
            {step < STEPS.length && (
              <button type="button" className="btn primary" onClick={() => goTo(step + 1)} disabled={!canNext}>
                Next: {STEPS[step].title}
              </button>
            )}
          </nav>
          {!canNext && step < STEPS.length && <p className="note">Next unlocks when this step's action has completed.</p>}
        </article>
        <aside className="right" aria-label="On-chain inspector">
          <p className="inspector-label mono">On chain · step {step}</p>
          <def.Right />
        </aside>
      </main>
      <footer className="foot">
        <p><a href="./docs.html">Draft docs page: a minimal ML-DSA account contract</a></p>
        <p>Testnet demo. The ML-DSA verifier is unaudited. The phrase-to-key derivation is specific to this demo. No analytics; this page talks only to soroban-testnet.stellar.org and friendbot.stellar.org.</p>
      </footer>
    </>
  );
}
