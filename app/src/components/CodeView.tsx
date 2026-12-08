import { CodeIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Separator } from '@/components/ui/separator';
import { CodeBlock, Note } from './common.tsx';
import { STEP_CODE } from '../lib/codeRefs.ts';
import { extractDeclaration } from '../lib/source.ts';

// The library source, bundled at build time. The excerpts below are cut from
// these strings, so they are the code the app runs.
const SOURCES = import.meta.glob('../../../packages/core/src/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

function sourceOf(file: string): string {
  const key = Object.keys(SOURCES).find((k) => k.endsWith(`/${file}`));
  if (!key) throw new Error(`packages/core/src/${file} not bundled`);
  return SOURCES[key];
}

export function CodeView({ step }: { step: number }) {
  const refs = STEP_CODE[step];
  if (!refs) return null;
  return (
    <Collapsible className="flex flex-col gap-4">
      <Separator />
      <CollapsibleTrigger render={<Button variant="outline" size="sm" className="self-start" />} className="group/code">
        <CodeIcon data-icon="inline-start" />
        <span className="group-data-[panel-open]/code:hidden">Show the code</span>
        <span className="hidden group-data-[panel-open]/code:inline">Hide the code</span>
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-4">
        <Note>Cut at build time from <code>packages/core/src</code>, the library this page calls. In order of use.</Note>
        {refs.map(({ file, name }) => {
          const ex = extractDeclaration(sourceOf(file), name);
          return (
            <figure key={`${file}:${name}`} className="flex min-w-0 flex-col gap-1.5">
              <figcaption className="font-mono text-xs text-muted-foreground">packages/core/src/{file}:{ex.line} <span className="text-foreground">{name}</span></figcaption>
              <CodeBlock>{ex.code}</CodeBlock>
            </figure>
          );
        })}
      </CollapsibleContent>
    </Collapsible>
  );
}
