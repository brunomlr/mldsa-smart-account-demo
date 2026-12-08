// Formatting helpers. No network, no state.

export function hex(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}

export function hexPreview(bytes: Uint8Array, n = 16): string {
  const h = hex(bytes.subarray(0, n));
  return bytes.length > n ? `${h}…` : h;
}

export const num = (n: number | bigint) => n.toLocaleString('en-US');

export const STROOPS_PER_XLM = 10_000_000n;

export function xlm(stroops: bigint | string): string {
  const s = BigInt(stroops);
  const neg = s < 0n;
  const a = neg ? -s : s;
  const frac = (a % STROOPS_PER_XLM).toString().padStart(7, '0').replace(/0+$/, '');
  return `${neg ? '-' : ''}${num(a / STROOPS_PER_XLM)}${frac ? `.${frac}` : ''} XLM`;
}

/** Parses "12.5" into stroops; null if not a positive amount with at most 7 decimals. */
export function parseXlm(input: string): bigint | null {
  const m = /^\s*(\d+)(?:\.(\d{1,7}))?\s*$/.exec(input);
  if (!m) return null;
  const v = BigInt(m[1]) * STROOPS_PER_XLM + BigInt((m[2] ?? '').padEnd(7, '0'));
  return v > 0n ? v : null;
}

export function shortAddr(a: string): string {
  return a.length > 16 ? `${a.slice(0, 6)}…${a.slice(-6)}` : a;
}

export function when(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export const EXPLORER = 'https://stellar.expert/explorer/testnet';
export const explorerTx = (hash: string) => `${EXPLORER}/tx/${hash}`;
export const explorerAccount = (a: string) => `${EXPLORER}/${a.startsWith('C') ? 'contract' : 'account'}/${a}`;
