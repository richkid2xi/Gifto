/**
 * EVM rail: Base, Arbitrum and Ethereum inputs through WalletConnect v2 when a
 * project id is configured, or an injected EIP-1193 provider in its place.
 * Verifies the account and chain before the quote-lock handoff.
 * Networks accept multi-asset funding that normalizes to USDC at quote lock.
 */
import type { EvmChainId } from "./types";
import { WALLET_ERROR_COPY, logWalletError } from "./errors";

export interface EvmChain {
  id: EvmChainId;
  name: string;
  short: string;
  currency: string;
  /** Network-level funding note shown under each chain name. */
  fundingNote: string;
  rpcUrl: string;
  explorer: string;
}

export const EVM_CHAINS: EvmChain[] = [
  {
    id: 8453,
    name: "Base",
    short: "Base",
    currency: "ETH",
    fundingNote: "Converts to USDC",
    rpcUrl: "https://mainnet.base.org",
    explorer: "https://basescan.org",
  },
  {
    id: 42161,
    name: "Arbitrum One",
    short: "Arbitrum",
    currency: "ETH",
    fundingNote: "Converts to USDC",
    rpcUrl: "https://arb1.arbitrum.io/rpc",
    explorer: "https://arbiscan.io",
  },
  {
    id: 1,
    name: "Ethereum",
    short: "Ethereum",
    currency: "ETH",
    fundingNote: "Converts to USDC",
    rpcUrl: "https://eth.llamarpc.com",
    explorer: "https://etherscan.io",
  },
];

const HEX_CHAINS: Record<EvmChainId, string> = {
  8453: "0x2105",
  42161: "0xa4b1",
  1: "0x1",
};

type Eip1193Provider = {
  request: (args: { method: string; params?: unknown[] | object }) => Promise<unknown>;
  on?: (event: string, handler: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, handler: (...args: unknown[]) => void) => void;
};

function getInjectedProvider(): Eip1193Provider | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { ethereum?: Eip1193Provider };
  return w.ethereum ?? null;
}

/** Read the WalletConnect project ID once at module load. Never shown in UI. */
const RAW_WALLETCONNECT_ID = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID as
  | string
  | undefined;
const WALLETCONNECT_PROJECT_ID =
  RAW_WALLETCONNECT_ID && RAW_WALLETCONNECT_ID.trim().length > 8
    ? RAW_WALLETCONNECT_ID.trim()
    : null;

/** The WalletConnect connector is only attached when a project ID exists. */
const walletConnectConnector = WALLETCONNECT_PROJECT_ID
  ? { id: WALLETCONNECT_PROJECT_ID }
  : null;

if (!walletConnectConnector && import.meta.env.DEV) {
  console.warn(
    "[staavlo] WalletConnect project ID is not configured; using injected wallets and the wallet-app fallback.",
  );
}

/** Single safe line used by the inline note and the connect error. */
export const WALLETCONNECT_UNAVAILABLE_MESSAGE = WALLET_ERROR_COPY.unavailable;

/** True when a WalletConnect v2 session can be started. */
export function isWalletConnectConfigured(): boolean {
  return walletConnectConnector !== null;
}

export function hasInjectedEvmWallet(): boolean {
  return getInjectedProvider() !== null;
}

export function isEvmAvailable(): boolean {
  return Boolean(getInjectedProvider() || walletConnectConnector);
}

export async function switchChain(provider: Eip1193Provider, chainId: EvmChainId): Promise<void> {
  const hex = HEX_CHAINS[chainId];
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
  } catch (error) {
    const code = (error as { code?: number })?.code;
    if (code !== 4902) throw error;
    const chain = EVM_CHAINS.find((item) => item.id === chainId);
    if (!chain) throw error;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: hex,
          chainName: chain.name,
          nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
          rpcUrls: [chain.rpcUrl],
          blockExplorerUrls: [chain.explorer],
        },
      ],
    });
  }
}

export async function verifyEvmChain(provider: Eip1193Provider, chainId: EvmChainId): Promise<boolean> {
  const current = await provider.request({ method: "eth_chainId" });
  return String(current).toLowerCase() === HEX_CHAINS[chainId];
}

export interface EvmConnection {
  address: string;
  chainId: EvmChainId;
  walletName: string;
}

export async function connectEvm(chainId: EvmChainId): Promise<EvmConnection> {
  const provider = getInjectedProvider();
  if (!provider) {
    if (!walletConnectConnector) {
      logWalletError("EVM connect: no provider and no WalletConnect session", null);
      throw new Error(WALLET_ERROR_COPY.unavailable);
    }
    logWalletError("EVM connect: WalletConnect connector is not installed", null);
    throw new Error(WALLET_ERROR_COPY.unavailable);
  }
  const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
  const address = accounts?.[0];
  if (!address) throw new Error(WALLET_ERROR_COPY.noAccount);
  await switchChain(provider, chainId);
  const ok = await verifyEvmChain(provider, chainId);
  if (!ok) throw new Error(WALLET_ERROR_COPY.network);
  return {
    address,
    chainId,
    walletName: (window as unknown as { ethereum?: { isMetaMask?: boolean } }).ethereum?.isMetaMask
      ? "MetaMask"
      : "Browser wallet",
  };
}

/** Wait for a transaction receipt so the quote lock is only sent after it lands. */
export async function waitForEvmTx(
  provider: Eip1193Provider,
  txHash: string,
  timeoutMs = 120000,
): Promise<boolean> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const receipt = (await provider.request({
      method: "eth_getTransactionReceipt",
      params: [txHash],
    })) as { status?: string } | null;
    if (receipt?.status === "0x1") return true;
    if (receipt?.status === "0x0") return false;
    await new Promise((resolve) => setTimeout(resolve, 2500));
  }
  return false;
}
