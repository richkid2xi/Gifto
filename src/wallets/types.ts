/** Normalized wallet types shared by Solana (MWA / injected) and EVM rails. */

export type WalletRail = "solana" | "evm";

export type ConnectionState = "idle" | "connecting" | "returning" | "connected" | "error";

export type EvmChainId = 8453 | 42161 | 1;

export interface ConnectedWallet {
  rail: WalletRail;
  address: string;
  chainId?: EvmChainId;
  walletName?: string;
  /** MWA / WalletConnect session token. Stored locally, never cached by the SW. */
  authToken?: string;
}

/** Balances are display-only. Staavlo never pre-funds PDAs to show a balance. */
export interface ReadOnlyBalance {
  symbol: string;
  amount: string;
  raw?: string;
  readOnly: true;
}

export interface TransferDraft {
  corridor: string;
  amount: string;
  recipientDetails: string;
  rail: WalletRail;
  nonce: string;
  createdAt: number;
}
