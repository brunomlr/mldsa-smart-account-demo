import { useState } from 'react';
import type { JsonValue } from '../state.ts';

const MAX_STR = 72;

function Str({ value }: { value: string }) {
  const [full, setFull] = useState(false);
  if (value.length <= MAX_STR || full) return <span className="j-str">"{value}"</span>;
  return (
    <span className="j-str">
      "{value.slice(0, MAX_STR)}…"{' '}
      <button type="button" className="linkbtn" onClick={() => setFull(true)}>
        show all {value.length.toLocaleString('en-US')} chars{/^[0-9a-f]+$/.test(value) ? ` (${(value.length / 2).toLocaleString('en-US')} bytes)` : ''}
      </button>
    </span>
  );
}

function Node({ name, value, depth, open }: { name?: string; value: JsonValue; depth: number; open: number }) {
  const key = name !== undefined ? <span className="j-key">{name}: </span> : null;
  if (value === null || typeof value !== 'object') {
    return (
      <div className="j-line">
        {key}
        {typeof value === 'string' ? <Str value={value} /> : <span className="j-lit">{String(value)}</span>}
      </div>
    );
  }
  const entries: [string | undefined, JsonValue][] = Array.isArray(value)
    ? (value as JsonValue[]).map((v) => [undefined, v])
    : Object.entries(value as Record<string, JsonValue>);
  const isArr = Array.isArray(value);
  const summary = isArr ? `[${entries.length}]` : `{${entries.length}}`;
  return (
    <details className="j-node" open={depth < open}>
      <summary>{key}<span className="j-sum">{summary}</span></summary>
      <div className="j-children">
        {entries.map(([k, v], i) => (
          <Node key={i} name={isArr ? String(i) : k} value={v} depth={depth + 1} open={open} />
        ))}
      </div>
    </details>
  );
}

/** Collapsible view of decoded XDR (the SDK's toJson form). */
export function JsonTree({ value, label, open = 1 }: { value: JsonValue; label: string; open?: number }) {
  return (
    <div className="json">
      <p className="json-label">{label}</p>
      <Node value={value} depth={0} open={open} />
    </div>
  );
}
