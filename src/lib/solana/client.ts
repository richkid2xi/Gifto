import { createClient, type ClusterUrl } from '@solana/kit';
import { solanaRpc } from '@solana/kit-plugin-rpc';
import { walletSigner } from '@solana/kit-plugin-wallet';

const rpcUrl = `${window.location.protocol}//${window.location.host}/api/solana-rpc` as ClusterUrl;
const rpcSubscriptionsUrl = 'wss://api.devnet.solana.com' as ClusterUrl;

export const solanaClient = createClient()
  .use(walletSigner({ chain: 'solana:devnet' }))
  .use(solanaRpc<ClusterUrl>({ rpcUrl, rpcSubscriptionsUrl }));

export type SolanaClient = Awaited<typeof solanaClient>;
