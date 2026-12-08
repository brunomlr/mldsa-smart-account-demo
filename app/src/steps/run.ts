// Runs the library's signing pipeline and records every stage for the UI.
import {
  type AccountSigner, type SignerScheme, addSignerOp, runSmartAccountCall, simulateSmartAccountCall,
  transferOp,
} from '../core.ts';
import { ed25519SignerFor, keysFor, mldsaSignerFor, recordingObserver, server, txRecord } from '../chain.ts';
import type { RunRecord } from '../state.ts';

export function signersFor(phrase: string, schemes: SignerScheme[]): AccountSigner[] {
  return schemes.map((s) => (s === 'ml-dsa-65' ? mldsaSignerFor(phrase) : ed25519SignerFor(phrase)));
}

function newRun(partial: Omit<RunRecord, 'stages' | 'tx' | 'error' | 'startedAt'>): RunRecord {
  return { ...partial, stages: [], tx: null, error: null, startedAt: new Date().toISOString() };
}

/**
 * Transfer from a smart account through all eight stages. `onRun` receives
 * the record after every stage. Resolves with the final record; a failure is
 * recorded in it and then rethrown so the caller can offer a retry.
 */
export async function recordTransfer(opts: {
  phrase: string;
  account: string;
  destination: string;
  stroops: bigint;
  schemes: SignerScheme[];
  onRun: (r: RunRecord) => void;
}): Promise<RunRecord> {
  const run = newRun({ kind: 'transfer', signers: opts.schemes, account: opts.account, destination: opts.destination, amount: opts.stroops.toString() });
  const obs = recordingObserver(run, opts.onRun);
  opts.onRun(run);
  try {
    const { landed, simulation } = await runSmartAccountCall({
      server,
      feePayer: keysFor(opts.phrase).feePayer,
      account: opts.account,
      op: transferOp(opts.account, opts.destination, opts.stroops),
      signers: signersFor(opts.phrase, opts.schemes),
      crossCheck: true,
      observer: obs,
    });
    const done = { ...obs.current(), tx: txRecord(landed, simulation.transactionData.build().resources.instructions) };
    opts.onRun(done);
    return done;
  } catch (e) {
    obs.fail(e);
    throw e;
  }
}

/** `add_signer` on the account, authorized by its current signers through the same pipeline. */
export async function recordAddSigner(opts: {
  phrase: string;
  account: string;
  schemes: SignerScheme[];
  onRun: (r: RunRecord) => void;
}): Promise<RunRecord> {
  const run = newRun({ kind: 'add_signer', signers: opts.schemes, account: opts.account });
  const obs = recordingObserver(run, opts.onRun);
  opts.onRun(run);
  try {
    const { landed, simulation } = await runSmartAccountCall({
      server,
      feePayer: keysFor(opts.phrase).feePayer,
      account: opts.account,
      op: addSignerOp(opts.account, ed25519SignerFor(opts.phrase).signer),
      signers: signersFor(opts.phrase, opts.schemes),
      crossCheck: true,
      observer: obs,
    });
    const done = { ...obs.current(), tx: txRecord(landed, simulation.transactionData.build().resources.instructions) };
    opts.onRun(done);
    return done;
  } catch (e) {
    obs.fail(e);
    throw e;
  }
}

/**
 * Stages 1-6 for a transfer that the network is expected to reject because a
 * signer is missing.
 * Resolves with the record holding the host's error. Rejects only when the
 * failure is something else (network) or when the call was accepted.
 */
export async function recordRejection(opts: {
  phrase: string;
  account: string;
  destination: string;
  stroops: bigint;
  schemes: SignerScheme[];
  onRun: (r: RunRecord) => void;
}): Promise<RunRecord> {
  const run = newRun({ kind: 'transfer', signers: opts.schemes, account: opts.account, destination: opts.destination, amount: opts.stroops.toString() });
  const signers = signersFor(opts.phrase, opts.schemes);
  const obs = recordingObserver(run, opts.onRun);
  opts.onRun(run);
  try {
    const { signed } = await simulateSmartAccountCall({
      server,
      feePayer: keysFor(opts.phrase).feePayer.publicKey(),
      account: opts.account,
      op: transferOp(opts.account, opts.destination, opts.stroops),
      signers,
      observer: obs,
    });
    void signed;
  } catch (e) {
    const failed = obs.fail(e);
    opts.onRun(failed);
    if (failed.error?.events) return failed; // the host's rejection: the expected outcome
    throw e;
  }
  throw new Error('The network accepted this authorization. Expected a rejection.');
}
