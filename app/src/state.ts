// Visitor progress, persisted in localStorage. Everything here that describes
// the chain was captured from the network in this browser; records carry
// `capturedAt` so the UI can say when.
import { useSyncExternalStore } from 'react';
import type { RentChange, SignerScheme, StageName } from '@mldsa-demo/core';

export type JsonValue = string | number | boolean | null | readonly JsonValue[] | { readonly [k: string]: JsonValue };

export const STORAGE_KEY = 'mldsa-smart-account-demo/v1';

export interface FeeRecord {
  total: string;
  inclusion: string;
  nonRefundable: string;
  refundable: string;
  rent: string;
}

/** A landed transaction, as captured from getTransaction. Amounts are stroops as decimal strings. */
export interface TxRecord {
  hash: string;
  ledger: number;
  /** Ledger close time, ISO. */
  closedAt: string;
  capturedAt: string;
  feeCharged: string;
  fee: FeeRecord | null;
  envelopeBytes: number;
  envelopeXdr: string;
  cpu: { instructions: number; source: string } | null;
  rent: RentChange[];
}

export interface Field {
  label: string;
  value: string;
  mono?: boolean;
  status?: 'ok' | 'bad';
}

export interface StageRecord {
  stage: StageName;
  status: 'running' | 'done' | 'error';
  title: string;
  fields: Field[];
  json?: JsonValue;
  jsonLabel?: string;
  startedAt: string;
  ms?: number;
}

export interface RunError {
  message: string;
  hostError?: string;
  events?: string[];
}

/** One run of the signing pipeline: landed (tx), rejected (error) or interrupted. */
export interface RunRecord {
  kind: 'transfer' | 'add_signer';
  signers: SignerScheme[];
  account: string;
  destination?: string;
  amount?: string;
  stages: StageRecord[];
  tx: TxRecord | null;
  error: RunError | null;
  startedAt: string;
}

export interface RuleRecord {
  capturedAt: string;
  id: number;
  name: string;
  contextType: string;
  policies: string[];
  signers: { kind: string; verifier?: string; keyDataHex?: string; address?: string }[];
  raw: JsonValue;
}

export interface AccountRecord {
  contractId: string;
  deploy: TxRecord;
  rule: RuleRecord | null;
  funding: TxRecord | null;
  balance: { stroops: string; capturedAt: string } | null;
}

export interface DemoState {
  version: 1;
  step: number;
  maxStep: number;
  phrase: string | null;
  keysCreatedAt: string | null;
  feePayer: { fundedAt: string; balance: string; balanceAt: string } | null;
  mldsa: AccountRecord | null;
  transfers: RunRecord[];
  baseline: (AccountRecord & { transfer: RunRecord | null }) | null;
  hybrid: { addSigner: RunRecord | null; rule: RuleRecord | null; rejected: RunRecord | null; transfer: RunRecord | null };
}

export const initialState = (): DemoState => ({
  version: 1,
  step: 1,
  maxStep: 1,
  phrase: null,
  keysCreatedAt: null,
  feePayer: null,
  mldsa: null,
  transfers: [],
  baseline: null,
  hybrid: { addSigner: null, rule: null, rejected: null, transfer: null },
});

function load(): DemoState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return initialState();
    const parsed = JSON.parse(raw) as DemoState;
    if (parsed?.version !== 1) return initialState();
    return { ...initialState(), ...parsed };
  } catch {
    return initialState();
  }
}

let state: DemoState = load();
const listeners = new Set<() => void>();
let storageError: string | null = null;

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    storageError = null;
  } catch (e) {
    storageError = e instanceof Error ? e.message : String(e);
  }
}

export function getState(): DemoState {
  return state;
}

export function update(fn: (s: DemoState) => DemoState) {
  state = fn(state);
  persist();
  for (const l of listeners) l();
}

export function resetAll() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // storage unavailable: the in-memory state is cleared below either way
  }
  state = initialState();
  for (const l of listeners) l();
}

export function useDemo(): DemoState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

export function useStorageError(): string | null {
  useDemo();
  return storageError;
}

const MAX_TRANSFERS = 5;

export function addTransfer(run: RunRecord) {
  update((s) => ({ ...s, transfers: [...s.transfers, run].slice(-MAX_TRANSFERS) }));
}
