import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extractDeclaration } from '../src/lib/source.ts';
import { STEP_CODE } from '../src/lib/codeRefs.ts';

const core = (file: string) => readFileSync(new URL(`../../packages/core/src/${file}`, import.meta.url), 'utf8');

test('every declaration the app shows can be cut from the real library source', () => {
  for (const refs of Object.values(STEP_CODE)) {
    for (const { file, name } of refs) {
      const src = core(file);
      const ex = extractDeclaration(src, name);
      assert.ok(src.includes(ex.code), `${file}:${name} is a verbatim slice`);
      assert.match(ex.code, new RegExp(`export (async function|function|const) ${name}\\b`));
      assert.match(ex.code.trimEnd(), /[};]$/, `${file}:${name} ends at its closing brace`);
      // The excerpt must contain the whole body: braces balance.
      const bare = ex.code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').replace(/'[^']*'|"[^"]*"/g, '');
      const opens = bare.split('{').length;
      const closes = bare.split('}').length;
      assert.equal(opens, closes, `${file}:${name} braces balance`);
    }
  }
});

test('a function with an object-typed parameter and return type is cut at its body', () => {
  const src = [
    '/** Doc. */',
    'export async function f(opts: { a: number; b: { c: string } }): Promise<{ x: number }> {',
    '  const s = `${opts.a}}`;',
    '  if (opts.a > 1) { return { x: 1 }; }',
    '  return { x: 2 };',
    '}',
    '',
    'export function g() {}',
  ].join('\n');
  const ex = extractDeclaration(src, 'f');
  assert.ok(ex.code.startsWith('/** Doc. */'));
  assert.ok(ex.code.endsWith('return { x: 2 };\n}'));
  assert.equal(ex.line, 1);
});

test('the leading doc comment is included and the excerpt starts at its line', () => {
  const src = core('pipeline.ts');
  const ex = extractDeclaration(src, 'signSmartAccountAuth');
  assert.ok(ex.code.startsWith('/**'));
  assert.equal(src.split('\n')[ex.line - 1].trim(), '/**');
});
