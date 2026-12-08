// Whether the contracts in deployments/testnet.json still exist, and whether
// the visitor's own accounts from an earlier visit still exist.
import { useSyncExternalStore } from 'react';
import { type Health, checkDeployment, describeError, missingContracts } from './chain.ts';
import { getState } from './state.ts';
import type { RunError } from './state.ts';

interface HealthState {
  deployment: Health;
  staleAccounts: string[];
  staleError: RunError | null;
}

let current: HealthState = { deployment: { status: 'checking' }, staleAccounts: [], staleError: null };
const listeners = new Set<() => void>();
const set = (h: Partial<HealthState>) => {
  current = { ...current, ...h };
  for (const l of listeners) l();
};

export async function refreshHealth() {
  set({ deployment: { status: 'checking' }, staleError: null });
  const deployment = await checkDeployment();
  set({ deployment });
  if (deployment.status !== 'ok') return;
  const s = getState();
  const ids = [s.mldsa?.contractId, s.baseline?.contractId].filter((x): x is string => !!x);
  try {
    set({ staleAccounts: await missingContracts(ids) });
  } catch (e) {
    set({ staleError: describeError(e) });
  }
}

export function useHealth(): HealthState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
