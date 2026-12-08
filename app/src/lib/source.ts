// Cuts one top-level declaration (with its leading doc comment) out of a
// TypeScript source file, so "show the code" displays the exact code that runs.

export interface Excerpt {
  name: string;
  code: string;
  /** 1-based line where the excerpt starts in the file. */
  line: number;
}

/**
 * Finds `export [async] function name`, `export const name`, `export interface name`
 * or `export type name` and returns it through its closing brace or semicolon.
 */
export function extractDeclaration(source: string, name: string): Excerpt {
  const re = new RegExp(`^export (?:async function|function|const|interface|type|class) ${name}\\b`, 'm');
  const m = re.exec(source);
  if (!m) throw new Error(`declaration ${name} not found`);
  const declStart = m.index;
  const start = leadingCommentStart(source, declStart);
  const end = declarationEnd(source, declStart + m[0].length);
  return { name, code: source.slice(start, end), line: source.slice(0, start).split('\n').length };
}

/** Start of the comment block directly above a declaration (or the declaration itself). */
function leadingCommentStart(source: string, declStart: number): number {
  const lines = source.slice(0, declStart).split('\n');
  lines.pop(); // the (empty) part of the declaration's own line
  let i = lines.length;
  let inBlock = false;
  while (i > 0) {
    const l = lines[i - 1].trim();
    if (inBlock) {
      i--;
      if (l.startsWith('/*')) inBlock = false;
      continue;
    }
    if (l.endsWith('*/')) {
      if (l.startsWith('/*')) { i--; continue; }
      inBlock = true;
      i--;
      continue;
    }
    if (l.startsWith('//')) { i--; continue; }
    break;
  }
  return lines.slice(0, i).join('\n').length + (i > 0 ? 1 : 0);
}

/**
 * Scans forward from just after the declaration keyword and name. The
 * declaration ends at the `}` that closes its body, or at a `;` at depth 0.
 * The body is the first `{` at depth 0 that does not begin a type: a `{`
 * right after `:`, `|`, `&`, `,`, `=` (for `type`), `<` or `(` begins a type
 * or a value, not the body.
 */
function declarationEnd(source: string, from: number): number {
  let depth = 0;
  let i = from;
  let last = '';
  while (i < source.length) {
    const ch = source[i];
    const skip = skipNonCode(source, i);
    if (skip !== i) { i = skip; continue; }
    if (ch === '(' || ch === '[' || ch === '<') depth++;
    else if (ch === ')' || ch === ']' || (ch === '>' && source[i - 1] !== '=')) depth = Math.max(0, depth - 1);
    else if (ch === '{') {
      if (depth === 0 && !':|&,=<(?'.includes(last)) return matchBrace(source, i) + 1;
      i = matchBrace(source, i) + 1;
      last = '}';
      continue;
    } else if (ch === ';' && depth === 0) return i + 1;
    if (!/\s/.test(ch)) last = ch;
    i++;
  }
  return source.length;
}

/** Index of the `}` matching the `{` at `open`. */
function matchBrace(source: string, open: number): number {
  let depth = 0;
  let i = open;
  while (i < source.length) {
    const skip = skipNonCode(source, i);
    if (skip !== i) { i = skip; continue; }
    const ch = source[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
    i++;
  }
  throw new Error('unbalanced braces');
}

/** If a string, template literal or comment starts at i, returns the index after it; else i. */
function skipNonCode(s: string, i: number): number {
  const ch = s[i];
  if (ch === '/' && s[i + 1] === '/') {
    const n = s.indexOf('\n', i);
    return n < 0 ? s.length : n;
  }
  if (ch === '/' && s[i + 1] === '*') {
    const n = s.indexOf('*/', i + 2);
    return n < 0 ? s.length : n + 2;
  }
  if (ch === '"' || ch === "'") {
    let j = i + 1;
    while (j < s.length && s[j] !== ch) j += s[j] === '\\' ? 2 : 1;
    return j + 1;
  }
  if (ch === '`') {
    let j = i + 1;
    while (j < s.length && s[j] !== '`') {
      if (s[j] === '\\') { j += 2; continue; }
      if (s[j] === '$' && s[j + 1] === '{') { j = matchBrace(s, j + 1) + 1; continue; }
      j++;
    }
    return j + 1;
  }
  return i;
}
