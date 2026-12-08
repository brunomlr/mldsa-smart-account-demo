// The draft docs page (docs/mldsa-account.mdx) copies code from the repository,
// as stellar-docs pages do. These tests fail when a copied block drifts from
// the file it came from.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const mdx = read('docs/mldsa-account.mdx');

interface Block { lang: string; title: string | null; body: string }
const blocks: Block[] = [...mdx.matchAll(/^```(\w*)([^\n]*)\n([\s\S]*?)^```$/gm)].map((m) => ({
  lang: m[1],
  title: /title="([^"]*)"/.exec(m[2])?.[1] ?? null,
  body: m[3],
}));

// Titles use soroban-examples paths (mldsa_account/...); the files live under contracts/ here.
const sourceOf = (title: string) => read(`contracts/${title}`);

test('every Rust block with a title is a verbatim excerpt of that file', () => {
  const rust = blocks.filter((b) => b.lang === 'rust' && b.title);
  assert.ok(rust.length >= 7);
  for (const b of rust) {
    assert.ok(sourceOf(b.title!).includes(b.body), `block titled ${b.title} drifted:\n${b.body.slice(0, 200)}`);
  }
});

test('the TypeScript block is a verbatim excerpt of scripts/simple-account.ts', () => {
  const ts = blocks.filter((b) => b.lang === 'ts');
  assert.equal(ts.length, 1);
  assert.ok(read('scripts/simple-account.ts').includes(ts[0].body));
});

test('the expected test output lists exactly the tests in test.rs', () => {
  const tests = [...read('contracts/mldsa_account/src/test.rs').matchAll(/#\[test\]\nfn (\w+)/g)].map((m) => m[1]).sort();
  const output = blocks.find((b) => b.body.startsWith('running '))!.body;
  const listed = [...output.matchAll(/^test test::(\w+) \.\.\. ok$/gm)].map((m) => m[1]);
  assert.deepEqual(listed, tests);
  assert.ok(output.startsWith(`running ${tests.length} tests\n`));
});

test('the documented Wasm file name matches the package name', () => {
  const pkg = /^name = "([^"]+)"/m.exec(read('contracts/mldsa_account/Cargo.toml'))![1];
  const wasm = `${pkg.replaceAll('-', '_')}.wasm`;
  assert.ok(mdx.includes(`--package ${pkg}`));
  assert.ok(mdx.includes(`target/wasm32v1-none/release/${wasm}`));
});
