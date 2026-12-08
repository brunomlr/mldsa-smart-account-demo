import { useId, useState } from 'react';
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
  const [open, setOpen] = useState(false);
  const id = useId();
  const refs = STEP_CODE[step];
  if (!refs) return null;
  return (
    <div className="codeview">
      <button type="button" className="btn secondary small" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {open ? 'Hide the code' : 'Show the code'}
      </button>
      {open && (
        <div id={id} className="codeview-body">
          <p className="note">Cut at build time from <code>packages/core/src</code>, the library this page calls. In order of use.</p>
          {refs.map(({ file, name }) => {
            const ex = extractDeclaration(sourceOf(file), name);
            return (
              <figure key={`${file}:${name}`} className="excerpt">
                <figcaption className="mono">packages/core/src/{file}:{ex.line} <span className="dim">{name}</span></figcaption>
                <pre className="code"><code>{ex.code}</code></pre>
              </figure>
            );
          })}
        </div>
      )}
    </div>
  );
}
