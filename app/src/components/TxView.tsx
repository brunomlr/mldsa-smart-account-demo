import { useMemo } from 'react';
import { xdr } from '../core.ts';
import { decodeAnatomy } from '../lib/anatomy.ts';
import { num, shortAddr, when } from '../lib/format.ts';
import type { JsonValue, TxRecord } from '../state.ts';
import { AnatomyBar, FeeSplit } from './charts.tsx';
import { JsonTree } from './JsonTree.tsx';
import { Captured, Panel, Row, TxLink } from './ui.tsx';

/** The contract call in an envelope, decoded: contract, function, arguments. */
export function decodeCall(envelopeXdr: string): { contract: string; fn: string; args: JsonValue[] } | null {
  const env = xdr.TransactionEnvelope.fromXDR(envelopeXdr, 'base64');
  if (env.type !== 'envelopeTypeTx') return null;
  const op = env.v1.tx.operations[0];
  if (op?.body.type !== 'invokeHostFunction') return null;
  const hf = op.body.invokeHostFunctionOp.hostFunction;
  if (hf.type !== 'hostFunctionTypeInvokeContract') return { contract: '', fn: hf.type, args: [] };
  const c = hf.invokeContract;
  const contract = c.contractAddress.toJson() as string;
  return { contract, fn: c.functionName.toString(), args: c.args.map((a) => a.toJson()) };
}

export function TxSummary({ tx }: { tx: TxRecord }) {
  return (
    <dl className="rows">
      <Row label="Transaction"><TxLink hash={tx.hash} /></Row>
      <Row label="Ledger"><span className="mono">{num(tx.ledger)}</span> <span className="dim">closed {when(tx.closedAt)}</span></Row>
      <Row label="Envelope size"><span className="mono">{num(tx.envelopeBytes)} bytes</span></Row>
      <Row label="Fee charged"><span className="mono">{num(Number(tx.feeCharged))} stroops</span></Row>
      <Row label="CPU instructions">
        {tx.cpu ? <><span className="mono">{num(tx.cpu.instructions)}</span> <span className="dim">{tx.cpu.source}</span></> : <span className="dim">Not returned by the RPC</span>}
      </Row>
    </dl>
  );
}

/** Everything the inspector shows for one landed transaction. */
export function TxView({ tx, title = 'Landed transaction', anatomyScale }: { tx: TxRecord; title?: string; anatomyScale?: number }) {
  const anatomy = useMemo(() => decodeAnatomy(tx.envelopeXdr), [tx.envelopeXdr]);
  const call = useMemo(() => decodeCall(tx.envelopeXdr), [tx.envelopeXdr]);
  const envJson = useMemo(() => xdr.TransactionEnvelope.fromXDR(tx.envelopeXdr, 'base64').toJson(), [tx.envelopeXdr]);
  return (
    <>
      <Panel title={title} sub={<Captured at={tx.capturedAt} />}>
        <TxSummary tx={tx} />
      </Panel>
      <Panel title="Transaction anatomy, to scale" sub="Decoded from the envelope XDR of this transaction. Each byte belongs to one part.">
        <AnatomyBar anatomy={anatomy} scaleMax={anatomyScale} />
      </Panel>
      {tx.fee && (
        <Panel title="Fee split" sub="From the transaction meta (SorobanTransactionMetaExtV1).">
          <FeeSplit rows={[{ label: tx.hash.slice(0, 8) + '…', fee: tx.fee }]} />
          {tx.rent.length > 0 && <RentList tx={tx} />}
        </Panel>
      )}
      <Panel title="Raw data">
        {call && (
          <dl className="rows">
            <Row label="Contract called"><span className="mono break">{call.contract}</span></Row>
            <Row label="Function"><span className="mono">{call.fn}</span></Row>
          </dl>
        )}
        {call && <JsonTree value={call.args} label="Arguments (ScVal as JSON)" open={1} />}
        <JsonTree value={envJson} label="TransactionEnvelope (XDR as JSON)" open={1} />
      </Panel>
    </>
  );
}

/** Ledger entries whose lifetime this transaction paid to extend, from the meta's TTL changes. */
export function RentList({ tx, title = 'What the rent paid for' }: { tx: TxRecord; title?: string }) {
  return (
    <div className="rentlist">
      <p className="fig-title">{title}</p>
      <table className="legend-table">
        <thead><tr><th>Ledger entry</th><th className="num">Live until</th><th className="num">Extended by</th></tr></thead>
        <tbody>
          {tx.rent.map((r, i) => {
            // r.key reads "<contract address> <storage key>"; the address is shortened, the full text is in the tooltip.
            const [owner, ...storageKey] = r.key.split(' ');
            return (
            <tr key={i}>
              <td title={r.key}><span className="mono small rent-owner">{shortAddr(owner)}</span> <span className="mono small rent-key">{storageKey.join(' ')}</span> <span className="dim">{r.durability}</span></td>
              <td className="num mono">{num(r.liveUntilAfter)}</td>
              <td className="num mono">
                {r.liveUntilBefore === null ? 'new entry' : `${num(r.liveUntilAfter - r.liveUntilBefore)} ledgers`}
              </td>
            </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
