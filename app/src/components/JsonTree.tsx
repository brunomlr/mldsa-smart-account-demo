import { useState } from 'react';
import { ChevronRightIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import type { JsonValue } from '../state.ts';

const MAX_STR = 72;

function Str({ value }: { value: string }) {
  const [full, setFull] = useState(false);
  if (value.length <= MAX_STR || full) return <span className="text-chart-3 dark:text-chart-2">"{value}"</span>;
  return (
    <span className="text-chart-3 dark:text-chart-2">
      "{value.slice(0, MAX_STR)}…"{' '}
      <Button variant="link" size="xs" className="h-auto px-0 font-sans" onClick={() => setFull(true)}>
        show all {value.length.toLocaleString('en-US')} chars{/^[0-9a-f]+$/.test(value) ? ` (${(value.length / 2).toLocaleString('en-US')} bytes)` : ''}
      </Button>
    </span>
  );
}

function Node({ name, value, depth, open }: { name?: string; value: JsonValue; depth: number; open: number }) {
  const key = name !== undefined ? <span className="text-muted-foreground">{name}: </span> : null;
  if (value === null || typeof value !== 'object') {
    return (
      <div className="break-all">
        {key}
        {typeof value === 'string' ? <Str value={value} /> : <span className="text-chart-1">{String(value)}</span>}
      </div>
    );
  }
  const entries: [string | undefined, JsonValue][] = Array.isArray(value)
    ? (value as JsonValue[]).map((v) => [undefined, v])
    : Object.entries(value as Record<string, JsonValue>);
  const isArr = Array.isArray(value);
  const summary = isArr ? `[${entries.length}]` : `{${entries.length}}`;
  return (
    <Collapsible defaultOpen={depth < open}>
      <CollapsibleTrigger className="group/json flex items-center gap-0.5 rounded-sm text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50">
        <ChevronRightIcon className="size-3 shrink-0 text-muted-foreground transition-transform group-data-[panel-open]/json:rotate-90" aria-hidden="true" />
        {key}<span className="text-muted-foreground">{summary}</span>
      </CollapsibleTrigger>
      <CollapsibleContent className="ml-1.5 border-l pl-3">
        {entries.map(([k, v], i) => (
          <Node key={i} name={isArr ? String(i) : k} value={v} depth={depth + 1} open={open} />
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

/** Collapsible view of decoded XDR (the SDK's toJson form). */
export function JsonTree({ value, label, open = 1 }: { value: JsonValue; label: string; open?: number }) {
  return (
    <div className="min-w-0 overflow-x-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs leading-relaxed">
      <p className="mb-1.5 font-sans text-xs font-medium text-muted-foreground">{label}</p>
      <Node value={value} depth={0} open={open} />
    </div>
  );
}
