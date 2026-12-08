// Cuts the docs page's code excerpts out of the real files at build time, so the
// page shows the code that the tests and the testnet script run.

/** Lines after the `// --- <title>` header whose title starts with `prefix`, up to the next header. */
export function scriptSection(source: string, prefix: string): string {
  const lines = source.split('\n');
  const start = lines.findIndex((l) => l.startsWith(`// --- ${prefix}`));
  if (start < 0) throw new Error(`section "${prefix}" not found`);
  let end = lines.findIndex((l, i) => i > start && l.startsWith('// --- '));
  if (end < 0) end = lines.length;
  return lines.slice(start + 1, end).join('\n').trim();
}

/** A top-level Rust `fn name` or `struct name` with its attributes and comments, through its closing brace at column 0. */
export function rustTest(source: string, name: string): string {
  const lines = source.split('\n');
  const fnLine = lines.findIndex((l) => l.startsWith(`fn ${name}(`) || l.startsWith(`fn ${name}<`) || l.startsWith(`struct ${name} `));
  if (fnLine < 0) throw new Error(`test ${name} not found`);
  let start = fnLine;
  while (start > 0 && (lines[start - 1].startsWith('#[') || lines[start - 1].startsWith('//'))) start--;
  const end = lines.findIndex((l, i) => i > fnLine && l === '}');
  return lines.slice(start, end + 1).join('\n');
}

/** The Rust source without the `#[cfg(test)]` module declarations at the end. */
export function withoutTestModules(source: string): string {
  return source.replace(/\n#\[cfg\(test\)\]\nmod [a-z_]+;/g, '').trimEnd() + '\n';
}
