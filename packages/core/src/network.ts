// Testnet only. There is deliberately no way to point this library at another
// network: the demo stores secrets in plain form, so they must never be able to
// sign for mainnet.
import { rpc } from '@stellar/stellar-sdk';

export const NETWORK_PASSPHRASE = 'Test SDF Network ; September 2015';
export const RPC_URL = 'https://soroban-testnet.stellar.org';
export const FRIENDBOT_URL = 'https://friendbot.stellar.org';

export function testnetServer(): rpc.Server {
  return new rpc.Server(RPC_URL);
}

/** Refuses to continue if the RPC endpoint is not on testnet. */
export async function assertTestnet(server: rpc.Server): Promise<number> {
  const network = await server.getNetwork();
  if (network.passphrase !== NETWORK_PASSPHRASE) {
    throw new Error(`RPC is not on testnet: ${network.passphrase}`);
  }
  return Number(network.protocolVersion);
}

/** Funds a testnet account with Friendbot. Returns once the account exists. */
export async function fundWithFriendbot(server: rpc.Server, address: string): Promise<void> {
  await server.requestAirdrop(address, FRIENDBOT_URL);
}
