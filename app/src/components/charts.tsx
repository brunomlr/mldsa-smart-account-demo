// Charts built on shadcn Chart (Recharts). Every horizontal axis has a fixed
// domain, so bar lengths stay proportional to bytes, instructions or stroops.
import { useId } from 'react';
import { Bar, BarChart, Cell, LabelList, XAxis, YAxis } from 'recharts';
import { ShieldAlertIcon, ShieldCheckIcon } from 'lucide-react';
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { Anatomy, Segment } from '../lib/anatomy.ts';
import type { FeeRecord } from '../state.ts';
import { num } from '../lib/format.ts';
import { Note } from './common.tsx';

// One hue per scheme on every chart and badge: ML-DSA is --pq, Ed25519 is --ed (theme tokens in index.css).
// Lighter tints of a hue mark the second part (signature) of the same scheme.
const PQ = 'var(--pq)';
const ED = 'var(--ed)';
const tint = (c: string, pct: number) => `color-mix(in oklch, ${c} ${pct}%, var(--background))`;
const SERIES = { s1: PQ, s2: ED } as const;

const NO_ANIMATION = { isAnimationActive: false } as const;

function Swatch({ color, hollow = false }: { color: string; hollow?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="inline-block size-2.5 shrink-0 rounded-[2px]"
      style={hollow ? { boxShadow: `inset 0 0 0 1.5px ${color}` } : { backgroundColor: color }}
    />
  );
}

// ---- Transaction anatomy -------------------------------------------------------------

const SEG_COLOR: Record<Segment['id'], string> = {
  mldsaPublicKey: PQ,
  mldsaSignature: tint(PQ, 55),
  ed25519AuthSignature: tint(ED, 55),
  envelopeSignature: ED,
  authRest: tint('var(--muted-foreground)', 75),
  call: tint('var(--muted-foreground)', 50),
  resources: tint('var(--muted-foreground)', 32),
  header: tint('var(--muted-foreground)', 18),
};

/** The envelope drawn to scale: one stacked bar, every byte in exactly one segment. */
export function AnatomyBar({ anatomy, scaleMax, caption }: { anatomy: Anatomy; scaleMax?: number; caption?: string }) {
  const max = scaleMax ?? anatomy.total;
  const config = Object.fromEntries(anatomy.segments.map((s) => [s.id, { label: s.label, color: SEG_COLOR[s.id] }])) satisfies ChartConfig;
  const row = Object.fromEntries([['name', 'Envelope'], ...anatomy.segments.map((s) => [s.id, s.bytes])]);
  const last = anatomy.segments.length - 1;
  return (
    <figure className="flex min-w-0 flex-col gap-3">
      <div
        className="flex items-center gap-3"
        role="img"
        aria-label={`Transaction envelope, ${num(anatomy.total)} bytes: ${anatomy.segments.map((s) => `${s.label} ${num(s.bytes)} bytes`).join(', ')}`}
      >
        <ChartContainer config={config} className="aspect-auto h-7 min-w-0 flex-1">
          <BarChart accessibilityLayer={false} data={[row]} layout="vertical" margin={{ top: 0, right: 0, bottom: 0, left: 0 }} barCategoryGap={0}>
            <XAxis type="number" hide domain={[0, max]} allowDataOverflow />
            <YAxis type="category" dataKey="name" hide />
            <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel />} />
            {anatomy.segments.map((s, i) => (
              <Bar
                key={s.id}
                dataKey={s.id}
                stackId="envelope"
                fill={`var(--color-${s.id})`}
                radius={i === 0 && i === last ? 4 : i === 0 ? [4, 0, 0, 4] : i === last ? [0, 4, 4, 0] : 0}
                {...NO_ANIMATION}
              />
            ))}
          </BarChart>
        </ChartContainer>
        <span className="w-16 shrink-0 text-right font-mono text-xs tabular-nums text-muted-foreground">{num(anatomy.total)} B</span>
      </div>
      {caption && <figcaption className="text-sm text-muted-foreground">{caption}</figcaption>}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Part</TableHead>
            <TableHead className="text-right">Bytes</TableHead>
            <TableHead className="text-right">Share</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {anatomy.segments.map((s) => (
            <TableRow key={s.id}>
              <TableCell className="whitespace-normal">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
                  <Swatch color={SEG_COLOR[s.id]} />
                  {s.label}
                  {s.scheme === 'ml-dsa-65' && <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground"><ShieldCheckIcon className="size-3" />post-quantum</span>}
                  {s.scheme === 'ed25519' && <span className="inline-flex items-center gap-1 text-xs font-normal text-[color-mix(in_oklch,var(--ed)_70%,black)] dark:text-ed"><ShieldAlertIcon className="size-3" />Ed25519</span>}
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{s.detail}</span>
              </TableCell>
              <TableCell className="text-right align-top font-mono tabular-nums">{num(s.bytes)}</TableCell>
              <TableCell className="text-right align-top font-mono tabular-nums">{((s.bytes / anatomy.total) * 100).toFixed(1)}%</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </figure>
  );
}

// ---- Side-by-side comparison -----------------------------------------------------------

export interface CompareMeasure {
  title: string;
  unit: string;
  a: number;
  b: number;
  note?: string;
}

/** Two bars per measure, ML-DSA and Ed25519, each measure on its own scale from zero. */
export function CompareBars({ measures, aLabel, bLabel }: { measures: CompareMeasure[]; aLabel: string; bLabel: string }) {
  const config = { value: { label: 'Value' } } satisfies ChartConfig;
  return (
    <div className="flex flex-col gap-5">
      <Legend items={[{ label: aLabel, color: PQ }, { label: bLabel, color: ED }]} />
      {measures.map((m) => {
        const data = [
          { name: aLabel, value: m.a, fill: PQ },
          { name: bLabel, value: m.b, fill: ED },
        ];
        return (
          <div key={m.title} className="flex flex-col gap-1">
            <p className="text-sm font-medium">{m.title} <span className="font-normal text-muted-foreground">{m.unit}</span></p>
            <ChartContainer config={config} className="aspect-auto h-16 w-full">
              <BarChart accessibilityLayer data={data} layout="vertical" margin={{ top: 0, right: 96, bottom: 0, left: 0 }} barCategoryGap={6}>
                <XAxis type="number" hide domain={[0, Math.max(m.a, m.b, 1)]} />
                <YAxis type="category" dataKey="name" width={84} tickLine={false} axisLine={false} />
                <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel nameKey="name" />} />
                <Bar dataKey="value" radius={4} {...NO_ANIMATION}>
                  {data.map((d) => <Cell key={d.name} fill={d.fill} />)}
                  <LabelList dataKey="value" position="right" offset={8} className="fill-foreground font-mono" fontSize={12} formatter={(v) => num(Number(v))} />
                </Bar>
              </BarChart>
            </ChartContainer>
            <Note className="text-xs">{m.b > 0 ? `${(m.a / m.b).toFixed(2)}× the Ed25519 figure.` : ''} {m.note ?? ''}</Note>
          </div>
        );
      })}
    </div>
  );
}

function Legend({ items }: { items: { label: string; color: string; hollow?: boolean }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((i) => <span key={i.label} className="inline-flex items-center gap-1.5"><Swatch color={i.color} hollow={i.hollow} />{i.label}</span>)}
    </div>
  );
}

// ---- Fee split -------------------------------------------------------------------------

type FeeKey = 'inclusion' | 'nonRefundable' | 'refundableOther' | 'rent';

const FEE_PARTS: { key: FeeKey; label: string; detail: string; pct: number }[] = [
  { key: 'inclusion', label: 'Inclusion fee', detail: 'The bid to be included in a ledger.', pct: 30 },
  { key: 'nonRefundable', label: 'Non-refundable resources', detail: 'CPU, ledger reads and writes, transaction size.', pct: 100 },
  { key: 'refundableOther', label: 'Refundable, other', detail: 'Events and return value.', pct: 60 },
  { key: 'rent', label: 'Rent', detail: 'Extending the lifetime (TTL) of ledger entries, and new entries.', pct: 0 },
];

function feeParts(f: FeeRecord): Record<FeeKey, number> {
  const refundable = BigInt(f.refundable);
  const rent = BigInt(f.rent);
  return {
    inclusion: Number(f.inclusion),
    nonRefundable: Number(f.nonRefundable),
    refundableOther: Number(refundable - rent),
    rent: Number(rent),
  };
}

/** Fee split of one or more transactions, styled like CompareBars: one stacked bar per transaction on a shared scale. Rent is striped. */
export function FeeSplit({ rows, series }: { rows: { label: string; fee: FeeRecord }[]; series?: ('s1' | 's2')[] }) {
  const patternId = `rent-${useId().replace(/:/g, '')}`;
  const max = Math.max(...rows.map((r) => Number(r.fee.total)), 1);
  const RENT = 'var(--muted-foreground)';
  const data = rows.map((r, i) => {
    const base = SERIES[series?.[i] ?? 's1'];
    return { name: r.label, total: Number(r.fee.total), base, ...feeParts(r.fee) };
  });
  const partColor = (key: FeeKey, base: string) => (key === 'rent' ? RENT : tint(base, FEE_PARTS.find((p) => p.key === key)!.pct));
  const legendBase = SERIES[series?.[0] ?? 's1'];
  const config = Object.fromEntries(FEE_PARTS.map((p) => [p.key, { label: p.label, color: partColor(p.key, legendBase) }])) satisfies ChartConfig;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {FEE_PARTS.map((p) => (
          <span key={p.key} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block size-2.5 shrink-0 rounded-[2px]"
              style={p.key === 'rent'
                ? { backgroundImage: `repeating-linear-gradient(135deg, ${RENT} 0 1.5px, transparent 1.5px 4px)`, boxShadow: `inset 0 0 0 1px ${RENT}` }
                : { backgroundColor: partColor(p.key, legendBase) }}
            />
            {p.label}
          </span>
        ))}
      </div>
      <ChartContainer config={config} className="aspect-auto w-full" style={{ height: rows.length * 32 }}>
        <BarChart accessibilityLayer data={data} layout="vertical" margin={{ top: 0, right: 96, bottom: 0, left: 0 }} barCategoryGap={6}>
          <defs>
            <pattern id={patternId} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="5" height="5" fill={RENT} fillOpacity={0.12} />
              <rect width="1.5" height="5" fill={RENT} fillOpacity={0.6} />
            </pattern>
          </defs>
          <XAxis type="number" hide domain={[0, max]} />
          <YAxis type="category" dataKey="name" width={rows.length > 1 ? 120 : 84} tickLine={false} axisLine={false} />
          <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
          {FEE_PARTS.map((p, j) => (
            <Bar
              key={p.key}
              dataKey={p.key}
              stackId="fee"
              fill={p.key === 'rent' ? `url(#${patternId})` : `var(--color-${p.key})`}
              radius={j === 0 ? [4, 0, 0, 4] : j === FEE_PARTS.length - 1 ? [0, 4, 4, 0] : 0}
              {...NO_ANIMATION}
            >
              {p.key !== 'rent' && data.map((d) => <Cell key={d.name} fill={partColor(p.key, d.base)} />)}
              {j === FEE_PARTS.length - 1 && (
                <LabelList
                  dataKey="total"
                  content={({ x, y, width, height, value }) => (
                    <text x={Number(x) + Number(width) + 8} y={Number(y) + Number(height) / 2} dominantBaseline="central" className="fill-foreground font-mono" fontSize={12}>
                      {num(Number(value))}
                    </text>
                  )}
                />
              )}
            </Bar>
          ))}
        </BarChart>
      </ChartContainer>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Part</TableHead>
            {rows.map((r) => <TableHead key={r.label} className="text-right whitespace-normal">{rows.length > 1 ? r.label : 'Stroops'}</TableHead>)}
            {rows.length === 1 && <TableHead className="text-right">Share</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {FEE_PARTS.map((p) => (
            <TableRow key={p.key}>
              <TableCell className="whitespace-normal">
                <span className="font-medium">{p.label}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{p.detail}</span>
              </TableCell>
              {data.map((d) => <TableCell key={d.name} className="text-right align-top font-mono tabular-nums">{num(d[p.key])}</TableCell>)}
              {rows.length === 1 && (
                <TableCell className="text-right align-top font-mono tabular-nums text-muted-foreground">
                  {data[0].total > 0 ? `${((data[0][p.key] / data[0].total) * 100).toFixed(1)}%` : ''}
                </TableCell>
              )}
            </TableRow>
          ))}
          <TableRow className="font-medium">
            <TableCell>Total charged</TableCell>
            {data.map((d) => <TableCell key={d.name} className="text-right font-mono tabular-nums">{num(d.total)}</TableCell>)}
            {rows.length === 1 && <TableCell />}
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}

// ---- Key and signature sizes -----------------------------------------------------------

/** Key and signature sizes, stacked, on one scale. Values are measured from keys in this browser. */
export function KeySizes({ rows }: { rows: { name: string; scheme: 'pq' | 'ed'; publicKey: number; signature: number }[] }) {
  const max = Math.max(...rows.map((r) => r.publicKey + r.signature));
  const config = {
    publicKey: { label: 'Public key' },
    signature: { label: 'Signature' },
  } satisfies ChartConfig;
  const data = rows.map((r) => ({
    ...r,
    total: `${num(r.publicKey)} + ${num(r.signature)} = ${num(r.publicKey + r.signature)} B`,
    keyColor: r.scheme === 'pq' ? PQ : ED,
    sigColor: tint(r.scheme === 'pq' ? PQ : ED, 55),
  }));
  return (
    <div className="flex flex-col gap-2">
      <Legend items={[{ label: 'Public key (full color)', color: 'var(--muted-foreground)' }, { label: 'Signature (lighter tint)', color: tint('var(--muted-foreground)', 45) }]} />
      <ChartContainer config={config} className="aspect-auto h-20 w-full">
        <BarChart accessibilityLayer data={data} layout="vertical" margin={{ top: 0, right: 160, bottom: 0, left: 0 }} barCategoryGap={8}>
          <XAxis type="number" hide domain={[0, max]} />
          <YAxis type="category" dataKey="name" width={80} tickLine={false} axisLine={false} />
          <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
          <Bar dataKey="publicKey" stackId="size" radius={[4, 0, 0, 4]} {...NO_ANIMATION}>
            {data.map((d) => <Cell key={d.name} fill={d.keyColor} />)}
          </Bar>
          <Bar dataKey="signature" stackId="size" radius={[0, 4, 4, 0]} {...NO_ANIMATION}>
            {data.map((d) => <Cell key={d.name} fill={d.sigColor} />)}
            <LabelList
              dataKey="total"
              content={({ x, y, width, height, value }) => (
                <text x={Number(x) + Number(width) + 8} y={Number(y) + Number(height) / 2} dominantBaseline="central" className="fill-foreground font-mono" fontSize={12}>
                  {String(value)}
                </text>
              )}
            />
          </Bar>
        </BarChart>
      </ChartContainer>
    </div>
  );
}
