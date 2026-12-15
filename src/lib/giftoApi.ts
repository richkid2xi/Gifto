import type { AccountRole } from "@solana/kit";

export type GiftAsset = "SOL" | "USDC" | "PYTH";

export interface LiveQuote {
  id: string;
  asset: GiftAsset;
  amountGhs: string;
  tokenPriceGhs: string;
  amountToken: string;
  amountAtomic: string;
  tokenDecimals: number;
  expiresAt: string;
}

export interface LiveWalletBalance {
  asset: GiftAsset;
  name: string;
  balance: string;
  priceGhs?: string | null;
  valueGhs: string | null;
}

export interface LiveAssetRate {
  ghs: string | number;
  usd: string | number;
}

export interface LiveRates {
  source: string;
  currency: string;
  updatedAt: string;
  displayCurrencies?: string[];
  rates: Record<GiftAsset, LiveAssetRate>;
}

export interface LiveWalletBalances {
  address: string;
  tokens: LiveWalletBalance[];
  totalValueGhs: string | null;
  pricedAssets: number;
  unpricedAssets: string[];
  pricingError: string | null;
}

export interface LiveGiftFeedback {
  message: string | null;
  reaction: string | null;
  rating: number | null;
  updatedAt: string;
}

export interface LiveWalletFeedback extends LiveGiftFeedback {
  transferId: string;
  recipientName?: string | null;
}

export type LiveTransferStatus =
  | "PREPARING"
  | "LOCKED"
  | "CLAIMING"
  | "ESCROW_SETTLED"
  | "PAYOUT_INITIATED"
  | "PAYOUT_FAILED"
  | "COMPLETED"
  | "CLAIMED"
  | "PAYOUT_PENDING"
  | "PAID_OUT"
  | "EXPIRED"
  | "REFUNDED"
  | "FAILED";

export interface LiveWalletTransfer {
  id: string;
  asset: GiftAsset;
  amountGhs: string;
  amountToken: string;
  status: LiveTransferStatus;
  expiresAt: string;
  createdAt: string;
  transactionSignature: string | null;
  escrowAddress: string | null;
  pinProtected: boolean;
  statusEvents: Array<{ toStatus: LiveTransferStatus; createdAt: string }>;
}

export interface LockInstructionAccount {
  address: string;
  role: AccountRole;
}

export interface PreparedTransfer {
  transferId: string;
  claimToken: string;
  pinCode?: string;
  escrowAddress: string;
  expiresAt: string;
  instruction: {
    programAddress: string;
    accounts: LockInstructionAccount[];
    data: string;
  };
}

export interface ConfirmedTransfer {
  transferId: string;
  status: "LOCKED";
  transactionSignature: string;
  escrowAddress: string;
  alreadyConfirmed?: boolean;
}

export interface LiveClaimGift {
  id: string;
  senderName: string;
  recipientName: string;
  message: string;
  grossAmountGHS: number;
  status: "available" | "claimed" | "expired";
  hasPin: boolean;
  expiresAt: string;
  createdAt: string;
  claimedAt?: string;
  reference: string;
}

export interface LiveClaimQuote {
  gross: number;
  fee: number;
  net: number;
  deliveryCost: number;
  feesDeductedFromGift: boolean;
  expiresAt: number;
}

export type LivePayoutState = "idle" | "securing" | "preparing" | "sending" | "paid" | "failed";

export interface LivePayoutStatus {
  state: LivePayoutState;
  transactionReference?: string;
  paidAt?: string;
  fonbnkOrder?: {
    orderId: string;
    status: string;
    depositCurrencyCode?: string;
    depositAmount?: number;
    payoutCurrencyCode?: string;
    payoutAmount?: number;
    expiresAt?: string;
    depositInstructions?: {
      recipientWalletAddress?: string;
      senderWalletAddress?: string;
      amountToSend?: number;
      instructionsText?: string;
    };
  };
}

interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
    missing?: string[];
  };
}

export class GiftoApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly missing: string[] = [],
  ) {
    super(message);
    this.name = "GiftoApiError";
  }
}

/**
 * Describe a send-flow error in user-facing terms.
 * Distinguishes wallet cancellation, timeout/RPC failure, idempotent re-confirmation,
 * and missing backend configuration (e.g. SOLANA_PYTH_MINT).
 */
export function describeSignError(error: unknown): string {
  if (error instanceof GiftoApiError) {
    if (error.code === "configuration_required") {
      return `Missing required configuration: ${error.missing.join(", ")}.`;
    }
    if (error.code === "already_confirmed") {
      return "This gift is already locked in escrow.";
    }
    if (error.code === "transfer_conflicting_signature") {
      return "This transfer is already confirmed with a different signature. Please start a new gift.";
    }
    if (error.code === "transfer_not_preparing") {
      return `This transfer is in state '${error.message.split("'")[1]}' and cannot be confirmed.`;
    }
    if (error.code === "transaction_unconfirmed") {
      return "The escrow transaction is waiting for Devnet confirmation. Please wait a moment and try again.";
    }
    if (error.code === "transaction_failed") {
      return "The on-chain transaction failed (reverted). Your funds remain in your wallet. Try again with a funded wallet.";
    }
    if (error.code === "transaction_mismatch") {
      return "The transaction does not match this escrow configuration.";
    }
    if (error.code === "escrow_missing") {
      return "The escrow account was not found. The gift may have already been processed.";
    }
    if (error.code === "escrow_mismatch") {
      return "The on-chain escrow does not match this gift's configuration.";
    }
    if (error.code === "transfer_state_changed") {
      return "The transfer state changed during confirmation. Please refresh the page and try again.";
    }
    return error.message;
  }
  if (error instanceof Error) {
    if (error.name === "AbortError") {
      return "The wallet transaction timed out. Please try again.";
    }
    const lower = error.message.toLowerCase();
    if (
      lower.includes("insufficient") ||
      lower.includes("lamports") ||
      lower.includes("attempt to debit") ||
      lower.includes("prior credit") ||
      lower.includes("custom program error: 0x1") ||
      lower.includes("transaction failed when it was simulated")
    ) {
      return "Your wallet balance is not enough for this gift. Fund your wallet or switch to another asset or wallet.";
    }
    return error.message;
  }
  return "The wallet transaction could not be completed.";
}

/** 15-second in-memory TTL, aligned with backend caching. */
const CACHE_TTL_MS = 15_000;

/** Shared rate cache */
let rateCache: { value: LiveRates; timestamp: number } | null = null;

/** Per-wallet balance cache */
const balanceCache = new Map<string, { value: LiveWalletBalances; timestamp: number }>();
const transferCache = new Map<string, { value: LiveWalletTransfer[]; timestamp: number }>();
const transferRequests = new Map<string, Promise<LiveWalletTransfer[]>>();

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
  } catch {
    throw new GiftoApiError(
      "Gifto API is unavailable. Start the API server and try again.",
      0,
      "offline",
    );
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = (body as ApiErrorBody | null)?.error;
    throw new GiftoApiError(
      error?.message ||
        (response.status === 502
          ? "Gifto API could not be reached. Start the API server and try again."
          : `Request failed (${response.status}).`),
      response.status,
      error?.code || "request_failed",
      error?.missing || [],
    );
  }
  return body as T;
}

export function getLiveRates() {
  if (rateCache && Date.now() - rateCache.timestamp < CACHE_TTL_MS) {
    return Promise.resolve(rateCache.value);
  }
  return request<LiveRates>("/rates").then((value) => {
    rateCache = { value, timestamp: Date.now() };
    return value;
  });
}

export function getLiveWalletBalances(walletAddress: string) {
  const cached = balanceCache.get(walletAddress);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return Promise.resolve(cached.value);
  }
  return request<LiveWalletBalances>(`/wallets/${encodeURIComponent(walletAddress)}/balances`).then(
    (value) => {
      balanceCache.set(walletAddress, { value, timestamp: Date.now() });
      return value;
    },
  );
}

export function getCachedLiveWalletBalances(walletAddress: string) {
  const cached = balanceCache.get(walletAddress);
  return cached && Date.now() - cached.timestamp < CACHE_TTL_MS ? cached.value : null;
}

export function getCachedLiveWalletTransfers(walletAddress: string) {
  const cached = transferCache.get(walletAddress);
  return cached && Date.now() - cached.timestamp < CACHE_TTL_MS ? cached.value : null;
}

export function getLiveWalletTransfers(
  walletAddress: string,
  options: { forceRefresh?: boolean } = {},
) {
  const cached = transferCache.get(walletAddress);
  if (!options.forceRefresh && cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return Promise.resolve(cached.value);
  }

  const inFlight = transferRequests.get(walletAddress);
  if (!options.forceRefresh && inFlight) return inFlight;

  const requestPromise = request<{ transfers: LiveWalletTransfer[] }>(
    `/wallets/${encodeURIComponent(walletAddress)}/transfers`,
  )
    .then(({ transfers }) => {
      if (transferRequests.get(walletAddress) === requestPromise) {
        transferCache.set(walletAddress, { value: transfers, timestamp: Date.now() });
      }
      return transfers;
    })
    .finally(() => {
      if (transferRequests.get(walletAddress) === requestPromise) {
        transferRequests.delete(walletAddress);
      }
    });
  transferRequests.set(walletAddress, requestPromise);
  return requestPromise;
}

export function createLiveQuote(input: {
  senderWallet: string;
  asset: GiftAsset;
  amountGhs: number;
}) {
  return request<LiveQuote>("/quotes", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function prepareLiveTransfer(input: {
  quoteId: string;
  senderWallet: string;
  senderName: string;
  recipientName: string;
  message: string;
  expiry: string;
  pinProtected: boolean;
  pinCode?: string;
}) {
  return request<PreparedTransfer>("/transfers/prepare", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function confirmLiveTransfer(transferId: string, transactionSignature: string) {
  return request<ConfirmedTransfer>(`/transfers/${encodeURIComponent(transferId)}/confirm`, {
    method: "POST",
    body: JSON.stringify({ transactionSignature }),
  }).then((result) => {
    transferCache.clear();
    return result;
  });
}

export function getLiveClaimGift(claimToken: string) {
  return request<LiveClaimGift>(`/claims/${encodeURIComponent(claimToken)}`);
}

export async function verifyLiveGiftPin(claimToken: string, pin: string): Promise<boolean> {
  await request<{ verified: true }>(`/claims/${encodeURIComponent(claimToken)}/verify-pin`, {
    method: "POST",
    body: JSON.stringify({ pin }),
  });
  return true;
}

export function getLiveClaimQuote(claimToken: string) {
  return request<LiveClaimQuote>(`/claims/${encodeURIComponent(claimToken)}/quote`);
}

export function initiateLiveClaimPayout(
  claimToken: string,
  input: {
    network: string;
    phone: string;
    name?: string;
  },
) {
  return request<LivePayoutStatus>(`/claims/${encodeURIComponent(claimToken)}/payout`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getLivePayoutStatus(claimToken: string) {
  return request<LivePayoutStatus>(`/claims/${encodeURIComponent(claimToken)}/payout`);
}

export function saveLiveClaimFeedback(
  claimToken: string,
  input: {
    message?: string;
    reaction?: string;
    rating?: number;
  },
) {
  return request<{ saved: true }>(`/claims/${encodeURIComponent(claimToken)}/feedback`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function createLiveWalletFeedbackChallenge(walletAddress: string) {
  return request<{ nonce: string; message: string }>(
    `/wallets/${encodeURIComponent(walletAddress)}/feedback/challenge`,
    { method: "POST" },
  );
}

export function authorizeLiveWalletFeedback(
  walletAddress: string,
  nonce: string,
  signature: string,
) {
  return request<{ authorized: true; expiresAt: string }>(
    `/wallets/${encodeURIComponent(walletAddress)}/feedback/access`,
    { method: "POST", body: JSON.stringify({ nonce, signature }) },
  );
}

export function getLiveWalletFeedback(walletAddress: string) {
  return request<{ feedback: LiveWalletFeedback[] }>(
    `/wallets/${encodeURIComponent(walletAddress)}/feedback`,
  );
}

export interface PreparedReclaim {
  transferId: string;
  escrowAddress: string;
  instruction: {
    programAddress: string;
    accounts: LockInstructionAccount[];
    data: string;
  };
}

export interface ConfirmedReclaim {
  transferId: string;
  status: "REFUNDED";
  transactionSignature: string;
}

export function prepareLiveReclaim(transferId: string, senderWallet: string) {
  return request<PreparedReclaim>(`/transfers/${encodeURIComponent(transferId)}/reclaim/prepare`, {
    method: "POST",
    body: JSON.stringify({ senderWallet }),
  });
}

export function confirmLiveReclaim(transferId: string, transactionSignature: string) {
  return request<ConfirmedReclaim>(`/transfers/${encodeURIComponent(transferId)}/reclaim/confirm`, {
    method: "POST",
    body: JSON.stringify({ transactionSignature }),
  }).then((result) => {
    transferCache.clear();
    return result;
  });
}

export interface LiveLiquidityStatus {
  treasuryWallet: string;
  treasuryBalances: {
    sol: string;
    usdc: string;
  };
  treasuryValueGhs: string | null;
  offRampBalanceGhs: string | null;
  offRampError: string | null;
  activeEscrowObligationsGhs: string;
  activeEscrowCount: number;
  settledInflowGhs: string;
  settledCount: number;
  rebalanceNeededGhs: string | null;
  coverageStatus: "healthy" | "rebalance_needed" | "unconfigured";
  updatedAt: string;
}

export function getLiveLiquidityStatus() {
  return request<LiveLiquidityStatus>("/liquidity/status");
}

export interface LiveAssetInsight {
  priceGhs: number;
  priceUsd: number;
  change24hPct: number | null;
  volume24hGhs: number | null;
  sparklineGhs: number[];
  routeHealth: "Liquid" | "Volatile";
}

export interface LiveMarketInsights {
  source: string;
  updatedAt: string;
  assets: Record<"SOL" | "USDC", LiveAssetInsight>;
}

export function getLiveMarketInsights() {
  return request<LiveMarketInsights>("/market-insights");
}
