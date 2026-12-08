import type { CSSProperties } from 'react';
import type { Anatomy, Segment } from '../lib/anatomy.ts';
import type { FeeRecord } from '../state.ts';
import { num } from '../lib/format.ts';
import { Icon } from './ui.tsx';

const SEG_CLASS: Record<Segment['id'], string> = {
  mldsaPublicKey: 'seg-pq1',
  mldsaSignature: 'seg-pq2',
  ed25519AuthSignature: 'seg-ed1',
  envelopeSignature: 'seg-ed2',
  authRest: 'seg-n1',
  call: 'seg-n2',
  resources: 'seg-n3',
  header: 'seg-n4',
};

/** The envelope drawn to scale: one bar, every byte in exactly one segment. */
export function AnatomyBar({ anatomy, scaleMax, caption }: { anatomy: Anatomy; scaleMax?: number; caption?: string }) {
  const max = scaleMax ?? anatomy.total;
  return (
    <figure className="anatomy">
      <div className="anatomy-bar" role="img" aria-label={`Transaction envelope, ${num(anatomy.total)} bytes: ${anatomy.segments.map((s) => `${s.label} ${num(s.bytes)} bytes`).join(', ')}`}>
        <div className="anatomy-fill" style={{ width: `${(anatomy.total / max) * 100}%` }}>
          {anatomy.segments.map((s) => (
            <span key={s.id} className={`aseg ${SEG_CLASS[s.id]}`} style={{ flexGrow: s.bytes, flexBasis: 0 }} title={`${s.label}: ${num(s.bytes)} bytes`} />
          ))}
        </div>
        <span className="anatomy-total mono">{num(anatomy.total)} B</span>
      </div>
      {caption && <figcaption>{caption}</figcaption>}
      <table className="legend-table">
        <thead><tr><th>Part</th><th className="num">Bytes</th><th className="num">Share</th></tr></thead>
        <tbody>
          {anatomy.segments.map((s) => (
            <tr key={s.id}>
              <td>
                <span className="lg-name"><i className={`sw ${SEG_CLASS[s.id]}`} />{s.label}</span>
                {s.scheme === 'ml-dsa-65' && <span className="st ok tag"><Icon name="check" />post-quantum</span>}
                {s.scheme === 'ed25519' && <span className="st bad tag"><Icon name="x" />Ed25519</span>}
                <span className="lg-detail">{s.detail}</span>
              </td>
              <td className="num mono">{num(s.bytes)}</td>
              <td className="num mono">{((s.bytes / anatomy.total) * 100).toFixed(1)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

export interface CompareMeasure {
  title: string;
  unit: string;
  a: number;
  b: number;
  note?: string;
}

/** Two thin bars per measure, ML-DSA (series 1) and Ed25519 (series 2), each measure on its own scale from zero. */
export function CompareBars({ measures, aLabel, bLabel }: { measures: CompareMeasure[]; aLabel: string; bLabel: string }) {
  return (
    <div className="compare">
      <div className="legend"><span><i className="sw s1" />{aLabel}</span><span><i className="sw s2" />{bLabel}</span></div>
      {measures.map((m) => {
        const max = Math.max(m.a, m.b, 1);
        return (
          <div key={m.title} className="measure">
            <p className="measure-title">{m.title} <span className="dim">{m.unit}</span></p>
            {[{ v: m.a, cls: 's1', name: aLabel }, { v: m.b, cls: 's2', name: bLabel }].map((r) => (
              <div key={r.cls} className="bar-row">
                <span className="bar-label">{r.name}</span>
                <span className="plot">
                  <span className={`bar ${r.cls}`} style={{ width: `${(r.v / max) * 100}%` }} />
                  <span className="bar-val mono" style={{ left: `${(r.v / max) * 100}%` }}>{num(r.v)}</span>
                </span>
              </div>
            ))}
            <p className="measure-note">{m.b > 0 ? `${(m.a / m.b).toFixed(2)}× the Ed25519 figure.` : ''} {m.note ?? ''}</p>
          </div>
        );
      })}
    </div>
  );
}

const FEE_PARTS: { key: 'inclusion' | 'nonRefundable' | 'refundableOther' | 'rent'; label: string; detail: string }[] = [
  { key: 'inclusion', label: 'Inclusion fee', detail: 'The bid to be included in a ledger.' },
  { key: 'nonRefundable', label: 'Non-refundable resources', detail: 'CPU, ledger reads and writes, transaction size.' },
  { key: 'refundableOther', label: 'Refundable, other', detail: 'Events and return value.' },
  { key: 'rent', label: 'Rent', detail: 'Extending the lifetime (TTL) of ledger entries, and new entries.' },
];

function feeParts(f: FeeRecord) {
  const refundable = BigInt(f.refundable);
  const rent = BigInt(f.rent);
  return {
    inclusion: Number(f.inclusion),
    nonRefundable: Number(f.nonRefundable),
    refundableOther: Number(refundable - rent),
    rent: Number(rent),
  };
}

/** Fee split of one or more transactions as thin stacked bars on a shared scale, rent drawn hollow. */
export function FeeSplit({ rows, series }: { rows: { label: string; fee: FeeRecord }[]; series?: ('s1' | 's2')[] }) {
  const max = Math.max(...rows.map((r) => Number(r.fee.total)), 1);
  return (
    <div className="feesplit">
      {rows.map((r, i) => {
        const p = feeParts(r.fee);
        const cls = series?.[i] ?? 's1';
        return (
          <div key={r.label} className="fee-row">
            <p className="fee-head"><span>{r.label}</span><span className="mono">{num(Number(r.fee.total))} stroops</span></p>
            <div className="fee-bar" style={{ '--w': `${(Number(r.fee.total) / max) * 100}%` } as CSSProperties}>
              {FEE_PARTS.map((part) => (
                <span key={part.key} className={`fseg ${cls} f-${part.key}`} style={{ flexGrow: p[part.key], flexBasis: 0 }} title={`${part.label}: ${num(p[part.key])} stroops`} />
              ))}
            </div>
            <dl className="fee-list">
              {FEE_PARTS.map((part) => (
                <div key={part.key}>
                  <dt><i className={`sw ${cls} f-${part.key}`} />{part.label}</dt>
                  <dd className="mono">{num(p[part.key])}</dd>
                </div>
              ))}
            </dl>
          </div>
        );
      })}
      <p className="note">{FEE_PARTS.map((p) => `${p.label}: ${p.detail}`).join(' ')}</p>
    </div>
  );
}

/** Shades of a scheme's hue: the public key takes the full color, the signature the lighter one. */
const KEY_TONE = { pq: { key: 'seg-pq1', sig: 'seg-pq2' }, ed: { key: 'seg-ed2', sig: 'seg-ed1' } } as const;

/** Key and signature sizes, stacked, on one scale. Values are measured from keys in this browser. */
export function KeySizes({ rows }: { rows: { name: string; scheme: 'pq' | 'ed'; publicKey: number; signature: number }[] }) {
  const max = Math.max(...rows.map((r) => r.publicKey + r.signature));
  return (
    <div className="keysizes">
      <div className="legend">
        <span><i className="sw seg-ed2" /><i className="sw seg-pq1" />Public key</span>
        <span><i className="sw seg-ed1" /><i className="sw seg-pq2" />Signature</span>
      </div>
      {rows.map((r) => {
        const total = r.publicKey + r.signature;
        const pct = (total / max) * 100;
        return (
          <div key={r.name} className="bar-row">
            <span className="bar-label">{r.name}</span>
            <span className="plot">
              <span className="stack" style={{ width: `${pct}%` }}>
                <span className={`kseg ${KEY_TONE[r.scheme].key}`} style={{ flexGrow: r.publicKey }} title={`${r.name} public key ${num(r.publicKey)} bytes`} />
                <span className={`kseg ${KEY_TONE[r.scheme].sig}`} style={{ flexGrow: r.signature }} title={`${r.name} signature ${num(r.signature)} bytes`} />
              </span>
              <span className="bar-val mono" style={{ left: `max(${pct}%, 4px)` }}>{num(r.publicKey)} + {num(r.signature)} = {num(total)} B</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}
