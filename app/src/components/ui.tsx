import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { describeError } from '../chain.ts';
import type { Field, RunError } from '../state.ts';
import { explorerAccount, explorerTx, when } from '../lib/format.ts';

type IconName = 'check' | 'x' | 'warn' | 'dash' | 'ext' | 'chev' | 'dot';
const PATHS: Record<IconName, string> = {
  check: 'M3 8.5l3.2 3.2L13 4.8',
  x: 'M4 4l8 8M12 4l-8 8',
  warn: 'M8 2.2l6.3 11.3H1.7zM8 6.6v3.2M8 11.9v.2',
  dash: 'M4 8h8',
  ext: 'M6 3H3v10h10v-3M9 3h4v4M13 3L7 9',
  chev: 'M6 4l4 4-4 4',
  dot: 'M8 8h.01',
};

export function Icon({ name, className = '' }: { name: IconName; className?: string }) {
  return (
    <svg className={`ic ${className}`} viewBox="0 0 16 16" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** Status chip. Green and red are reserved for post-quantum and Ed25519, always with an icon and a label. */
export function SchemeChip({ scheme, children }: { scheme: 'pq' | 'ed' | 'neutral'; children?: ReactNode }) {
  if (scheme === 'pq') {
    return <span className="chip ok"><Icon name="check" />{children ?? 'ML-DSA-65 · post-quantum'}</span>;
  }
  if (scheme === 'ed') {
    return <span className="chip bad"><Icon name="x" />{children ?? 'Ed25519 · quantum-vulnerable'}</span>;
  }
  return <span className="chip">{children}</span>;
}

export function ExtLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className="ext">
      {children}
      <Icon name="ext" />
    </a>
  );
}

export function TxLink({ hash }: { hash: string }) {
  return <ExtLink href={explorerTx(hash)}><span className="mono break">{hash}</span></ExtLink>;
}

export function AddrLink({ address }: { address: string }) {
  return <ExtLink href={explorerAccount(address)}><span className="mono break">{address}</span></ExtLink>;
}

export function Fields({ fields }: { fields: Field[] }) {
  return (
    <dl className="fields">
      {fields.map((f, i) => (
        <div key={i}>
          <dt>{f.label}</dt>
          <dd className={f.mono ? 'mono break' : undefined}>
            {f.status === 'ok' && <span className="st acc"><Icon name="check" /></span>}
            {f.status === 'bad' && <span className="st bad"><Icon name="x" /></span>}
            {f.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function Panel({ title, sub, children, aside }: { title: string; sub?: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="panel">
      <header className="panel-head">
        <div>
          <h3 className="panel-title">{title}</h3>
          {sub && <div className="panel-sub">{sub}</div>}
        </div>
        {aside}
      </header>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Captured({ at, what = 'Captured from testnet' }: { at: string; what?: string }) {
  return <p className="captured">{what} {when(at)}, in this browser.</p>;
}

export function ErrorBox({ error, onRetry, retryLabel = 'Retry', eventsOpen = false }: { error: RunError; onRetry?: () => void; retryLabel?: string; eventsOpen?: boolean }) {
  return (
    <div className="errorbox" role="alert">
      <p className="errorbox-msg"><Icon name="warn" />{error.message}</p>
      {error.hostError && <pre className="code small">{error.hostError}</pre>}
      {error.events && error.events.length > 0 && (
        <details open={eventsOpen}>
          <summary>{error.events.length} error event{error.events.length === 1 ? '' : 's'} from the host</summary>
          <ol className="events">{error.events.map((e, i) => <li key={i} className="mono">{e}</li>)}</ol>
        </details>
      )}
      {onRetry && <button type="button" className="btn" onClick={onRetry}>{retryLabel}</button>}
    </div>
  );
}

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
  label, onClick, state, disabled, onRetry, kind = 'primary',
}: {
  label: string;
  onClick: () => void;
  state: ActionState;
  disabled?: boolean;
  onRetry: () => void;
  kind?: 'primary' | 'secondary';
}) {
  const running = state.status === 'running';
  return (
    <div className="action">
      <button type="button" className={`btn ${kind}`} onClick={onClick} disabled={disabled || running} aria-busy={running}>
        {label}
      </button>
      {running && <p className="progress" role="status">{state.progress} <Elapsed /></p>}
      {state.status === 'error' && <ErrorBox error={state.error} onRetry={onRetry} />}
    </div>
  );
}

/** Seconds since mount, updated once a second. Text only, no animation. */
export function Elapsed() {
  const [s, setS] = useState(0);
  useEffect(() => {
    const t0 = Date.now();
    const id = setInterval(() => setS(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, []);
  return <span className="elapsed">{s}s</span>;
}
