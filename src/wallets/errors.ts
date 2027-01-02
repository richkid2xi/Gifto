/**
 * Safe, plain-English wallet error copy. Raw SDK codes, stack traces and env
 * names never reach the screen. Details go to console.warn only.
 */

export const WALLET_ERROR_COPY = {
  unavailable:
    "Wallet connection is unavailable right now. Try opening Staavlo inside your wallet app.",
  rejected: "You cancelled the request in your wallet. Try again when you are ready.",
  dropped: "Your wallet session ended. Reconnect to continue.",
  timeout: "Your wallet did not respond in time. Open Staavlo in your wallet app and try again.",
  noAccount: "No account was approved in your wallet. Try again.",
  network: "Could not switch your wallet to the selected network.",
  generic: "Could not connect your wallet. Open Staavlo inside your wallet app and try again.",
} as const;

export type WalletErrorKind = keyof typeof WALLET_ERROR_COPY;

const SAFE_MESSAGES = new Set<string>(Object.values(WALLET_ERROR_COPY));

/** Log technical details for developers only. */
export function logWalletError(context: string, error: unknown): void {
  console.warn(`[staavlo] ${context}`, error);
}

function readCode(error: unknown): number | null {
  if (!error || typeof error !== "object") return null;
  const candidate = error as { code?: unknown; cause?: { code?: unknown } };
  const raw = candidate.code ?? candidate.cause?.code;
  return typeof raw === "number" ? raw : null;
}

function readMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (error && typeof error === "object") {
    const candidate = error as { message?: unknown; cause?: { message?: unknown } };
    const raw = candidate.message ?? candidate.cause?.message;
    if (typeof raw === "string") return raw;
  }
  return "";
}

/** Map any wallet failure to one short user-facing sentence. */
export function sanitizeWalletError(error: unknown): string {
  const message = readMessage(error).trim();
  if (SAFE_MESSAGES.has(message)) return message;
  const code = readCode(error);

  if (code === 4001 || /reject|denied|declin|cancel|user closed/i.test(message)) {
    return WALLET_ERROR_COPY.rejected;
  }
  if (code === 4100 || code === 4900 || code === 4901 || /disconnect|expired|session/i.test(message)) {
    return WALLET_ERROR_COPY.dropped;
  }
  if (code === -32002 || /timeout|timed out|time out|etimedout|no response/i.test(message)) {
    return WALLET_ERROR_COPY.timeout;
  }
  if (/no account|account.*approved|accounts.*empty/i.test(message)) {
    return WALLET_ERROR_COPY.noAccount;
  }
  if (/switch.*(chain|network)/i.test(message)) {
    return WALLET_ERROR_COPY.network;
  }
  if (
    /walletconnect|project ?id|not configured|no provider|not installed|missing|sdk|unavailable|no browser wallet/i.test(
      message,
    )
  ) {
    return WALLET_ERROR_COPY.unavailable;
  }
  return WALLET_ERROR_COPY.generic;
}
