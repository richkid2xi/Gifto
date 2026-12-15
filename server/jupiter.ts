import { JupiterConfigurationError, getJupiterConfig } from "./jupiterConfig";
export { JupiterConfigurationError };

export class JupiterError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "JupiterError";
  }
}

export class JupiterUnavailableError extends JupiterError {
  constructor(message: string) {
    super(message, 0, "jupiter_unavailable");
    this.name = "JupiterUnavailableError";
  }
}

export interface JupiterQuoteRequest {
  inputMint: string;
  outputMint: string;
  amount: string;
  slippageBps?: number;
}

export interface JupiterQuoteResponse {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string;
  swapMode: string;
  slippageBps: number;
  priceImpactPct: string;
  routePlan: unknown[];
  contextSlot: number;
  timeTaken: number;
  [key: string]: unknown;
}

export interface JupiterExecuteRequest {
  quoteResponse: JupiterQuoteResponse;
  userPublicKey: string;
  wrapAndUnwrapSol?: boolean;
  useTokenAccount?: boolean;
  feeAccount?: string;
  computeUnitPriceMicroLamports?: number;
  prioritizationFeeLamports?: number;
  asLegacyTransaction?: boolean;
  useSharedAccounts?: boolean;
  destinationTokenAccount?: string;
  sourceTokenAccount?: string;
  dynamicComputeUnitLimit?: boolean;
  dedupePriorityFee?: boolean;
  [key: string]: unknown;
}

export interface JupiterExecuteResponse {
  swapTransaction: string;
  lastValidBlockHeight: number;
  [key: string]: unknown;
}

// SOL native mint on Solana Mainnet
export const SOL_MINT_MAINNET = "So11111111111111111111111111111111111111112";
// USDC mint on Solana Mainnet
export const USDC_MINT_MAINNET = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

function isDevnet(): boolean {
  return process.env.SOLANA_CLUSTER === "devnet" || process.env.SOLANA_NETWORK === "devnet";
}

async function jupiterRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const config = getJupiterConfig();
  const { method } = (init ?? {}) as { method?: string };
  const isFullUrl = path.startsWith("http://") || path.startsWith("https://");
  const requestPath = isFullUrl ? path : path.startsWith("/") ? path : `/${path}`;
  let response: Response;
  try {
    response = await fetch(isFullUrl ? path : `${config.baseUrl}${requestPath}`, {
      ...init,
      method: method ?? "GET",
      headers: {
        "Content-Type": "application/json",
        ...(config.apiKey ? { "x-api-key": config.apiKey } : {}),
        ...init?.headers,
      },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new JupiterUnavailableError("Jupiter is temporarily unavailable.");
  }

  let result: unknown = null;
  try {
    result = await response.json();
  } catch {
    // ignore
  }
  if (!response.ok) {
    const message =
      typeof (result as { error?: string; message?: string })?.error === "string"
        ? (result as { error: string }).error
        : typeof (result as { message: string })?.message === "string"
          ? (result as { message: string }).message
          : `Jupiter request failed with status ${response.status}`;
    throw new JupiterError(message, response.status);
  }
  return result as T;
}

export async function getJupiterSwapQuote(
  input: JupiterQuoteRequest,
): Promise<JupiterQuoteResponse> {
  const { inputMint, outputMint, amount, slippageBps = 50 } = input;
  const config = getJupiterConfig();
  const url = new URL(`${config.baseUrl}/order`);
  url.searchParams.set("inputMint", inputMint);
  url.searchParams.set("outputMint", outputMint);
  url.searchParams.set("amount", amount);
  url.searchParams.set("slippageBps", String(slippageBps));

  return jupiterRequest<JupiterQuoteResponse>(url.toString());
}

export async function executeJupiterSwap(
  input: JupiterExecuteRequest,
): Promise<JupiterExecuteResponse> {
  return jupiterRequest<JupiterExecuteResponse>("/execute", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/**
 * Simulated Devnet swap. When on Devnet (or without a Jupiter API key),
 * treat SOL as already USDC-equivalent (pass-through) so Devnet testing
 * never breaks on Mainnet liquidity requirements.
 */
export async function swapSolToUsdc(
  amountSolAtomic: bigint,
  userPublicKey: string,
): Promise<{ usdcAmountAtomic: bigint; simulated: boolean; quote?: JupiterQuoteResponse }> {
  if (!isDevnet() && process.env.JUPITER_API_KEY) {
    const amountStr = amountSolAtomic.toString();
    const quote = await getJupiterSwapQuote({
      inputMint: SOL_MINT_MAINNET,
      outputMint: USDC_MINT_MAINNET,
      amount: amountStr,
      slippageBps: 50,
    });
    const executed = await executeJupiterSwap({
      quoteResponse: quote,
      userPublicKey,
      wrapAndUnwrapSol: true,
    });
    const outAmount = /^\d+$/.test(quote.outAmount) ? BigInt(quote.outAmount) : 0n;
    return {
      usdcAmountAtomic: outAmount,
      simulated: false,
      quote,
    };
  }

  // Devnet / test pass-through: 1:1 atomic pass-through when simulating on Devnet
  const usdcAmountAtomic = amountSolAtomic;
  return { usdcAmountAtomic, simulated: true };
}
