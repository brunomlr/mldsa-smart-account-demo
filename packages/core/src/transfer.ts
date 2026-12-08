// XLM transfers through the native asset's Stellar Asset Contract (SAC).
// A transfer FROM a smart account goes through the signing pipeline in pipeline.ts.
import { Address, Asset, Contract, Keypair, nativeToScVal, rpc, scValToNative, xdr } from '@stellar/stellar-sdk';
import { NETWORK_PASSPHRASE } from './network.ts';
import { readContract, submitOp } from './tx.ts';

/** Contract address of native XLM on testnet. */
export function nativeAssetContract(): string {
  return Asset.native().contractId(NETWORK_PASSPHRASE);
}

/** `transfer(from, to, amount)` on the native SAC. */
export function transferOp(from: string, to: string, stroops: bigint): xdr.Operation {
  return new Contract(nativeAssetContract()).call(
    'transfer',
    new Address(from).toScVal(),
    new Address(to).toScVal(),
    nativeToScVal(stroops, { type: 'i128' }),
  );
}

/** XLM balance (stroops) of a G- or C-address: a `balance` read call on the SAC. */
export async function xlmBalance(server: rpc.Server, sourcePublicKey: string, address: string): Promise<bigint> {
  const ret = await readContract(server, sourcePublicKey, nativeAssetContract(), 'balance', new Address(address).toScVal());
  return BigInt(scValToNative(ret));
}

/** Transfer from a classic G-account; the envelope signature authorizes it. */
export function transferFromClassic(server: rpc.Server, from: Keypair, to: string, stroops: bigint) {
  return submitOp(server, from, transferOp(from.publicKey(), to, stroops));
}
