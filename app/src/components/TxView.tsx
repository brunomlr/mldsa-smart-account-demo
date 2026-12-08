import { useMemo } from 'react';
import { xdr } from '../core.ts';
import { decodeAnatomy } from '../lib/anatomy.ts';
import { num, shortAddr, when } from '../lib/format.ts';
import type { JsonValue, TxRecord } from '../state.ts';
import { AnatomyBar, FeeSplit } from './charts.tsx';
import { JsonTree } from './JsonTree.tsx';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Captured, DataList, Mono, Panel, Row, TxLink } from './common.tsx';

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
    <DataList>
      <Row label="Transaction"><TxLink hash={tx.hash} /></Row>
      <Row label="Ledger"><Mono>{num(tx.ledger)}</Mono> <span className="text-muted-foreground">closed {when(tx.closedAt)}</span></Row>
      <Row label="Envelope size"><Mono>{num(tx.envelopeBytes)} bytes</Mono></Row>
      <Row label="Fee charged"><Mono>{num(Number(tx.feeCharged))} stroops</Mono></Row>
      <Row label="CPU instructions">
        {tx.cpu ? <><Mono>{num(tx.cpu.instructions)}</Mono> <span className="text-muted-foreground">{tx.cpu.source}</span></> : <span className="text-muted-foreground">Not returned by the RPC</span>}
      </Row>
    </DataList>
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
      <Panel title="Envelope bytes" sub="Decoded from the envelope XDR of this transaction. Each byte belongs to one part.">
        <AnatomyBar anatomy={anatomy} scaleMax={anatomyScale} />
      </Panel>
      {tx.fee && (
        <Panel title="Fee split" sub="From the transaction meta (SorobanTransactionMetaExtV1).">
          <FeeSplit rows={[{ label: tx.hash.slice(0, 8) + '…', fee: tx.fee }]} />
          {tx.rent.length > 0 && <RentList tx={tx} />}
        </Panel>
      )}
      <Panel title="Decoded envelope">
        {call && (
          <DataList>
            <Row label="Contract called"><Mono className="break-all">{call.contract}</Mono></Row>
            <Row label="Function"><Mono>{call.fn}</Mono></Row>
          </DataList>
        )}
        {call && <JsonTree value={call.args} label="Arguments (ScVal as JSON)" open={1} />}
        <JsonTree value={envJson} label="TransactionEnvelope (XDR as JSON)" open={1} />
      </Panel>
    </>
  );
}

/** Ledger entries whose lifetime this transaction paid to extend, from the meta's TTL changes. */
export function RentList({ tx, title = 'Rent by ledger entry' }: { tx: TxRecord; title?: string }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">{title}</p>
      <Table>
        <TableHeader>
          <TableRow><TableHead>Ledger entry</TableHead><TableHead className="text-right">Live until</TableHead><TableHead className="text-right">Extended by</TableHead></TableRow>
        </TableHeader>
        <TableBody>
          {tx.rent.map((r, i) => {
            // r.key reads "<contract address> <storage key>"; the address is shortened, the full text is in the tooltip.
            const [owner, ...storageKey] = r.key.split(' ');
            return (
              <TableRow key={i}>
                <TableCell title={r.key} className="whitespace-normal">
                  <Mono className="text-xs whitespace-nowrap">{shortAddr(owner)}</Mono>{' '}
                  <Mono className="text-xs break-all">{storageKey.join(' ')}</Mono>{' '}
                  <span className="text-xs text-muted-foreground">{r.durability}</span>
                </TableCell>
                <TableCell className="text-right align-top font-mono tabular-nums">{num(r.liveUntilAfter)}</TableCell>
                <TableCell className="text-right align-top font-mono tabular-nums">
                  {r.liveUntilBefore === null ? 'new entry' : `${num(r.liveUntilAfter - r.liveUntilBefore)} ledgers`}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
