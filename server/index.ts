import "dotenv/config";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import express, { type ErrorRequestHandler, type Request, type Response } from "express";
import { Prisma, PrismaClient, type TransferAsset } from "@prisma/client";
import { sendNotification, setVapidDetails } from "web-push";
import { address } from "@solana/kit";
import { z } from "zod";
import {
  COINGECKO_COIN_IDS,
  DEFAULT_COINGECKO_API_BASE_URL,
  DEFAULT_COINGECKO_API_KEY_HEADER,
  DEFAULT_DISPLAY_CURRENCIES,
  type CoinGeckoMarketData,
} from "./config";
import {
  ConfigurationError,
  assertEscrowSettlementConfigured,
  buildLockInstruction,
  buildRefundInstruction,
  getAssetMint,
  getMintMetadata,
  getSolanaRpcUrl,
  getProgramId,
  getTreasuryAddress,
  prepareEscrowRelease,
  solanaRpcCall,
  submitEscrowRelease,
  validateLockedEscrow,
} from "./solana";
import { createClaimToken, hashClaimToken, hashPin, verifyPin } from "./security";
import { giftFeedbackInput } from "./feedback";
import { calcFee } from "../src/lib/claim/constants";
import {
  PaystackConfigurationError,
  PaystackError,
  assertPaystackConfigured,
  createTransferRecipient,
  getPaystackBalances,
  getPaystackBankCode,
  getPaystackWebhookSecret,
  initiateTransfer,
  normalizeGhanaPhoneNumber,
  verifyPaystackSignature,
  verifyTransfer,
} from "./paystack";
import {
  FonbnkError,
  getFonbnkQuote,
  createFonbnkOrder,
  confirmFonbnkOrder,
  generateSandboxTransactionHash,
  getFonbnkOrder,
  isFonbnkSandbox,
  isRecoverableFonbnkError,
  mapNetworkToFonbnkCarrier,
  mapFonbnkStatus,
  verifyFonbnkWebhookSignature,
  validateGhanaMomoQuote,
  type FonbnkOrder,
} from "./fonbnk";
import { isFonbnkConfigured, assertFonbnkConfigured, getFonbnkWebhookSecret } from "./fonbnkConfig";
import { getJupiterConfig, isJupiterConfigured } from "./jupiterConfig";
import { swapSolToUsdc } from "./jupiter";
import { createWalletFeedbackMessage, verifyWalletMessageSignature } from "./walletFeedback";
import sharp from "sharp";

const prisma = new PrismaClient();
const app = express();
const apiPort = Number.parseInt(process.env.API_PORT || "3001", 10);
const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCK_MINUTES = 15;
const CLAIM_SESSION_MILLISECONDS = 12 * 60 * 60 * 1000;
const WALLET_FEEDBACK_SESSION_MILLISECONDS = 12 * 60 * 60 * 1000;

export function resolvePayoutProvider(): string {
  const payoutProvider = (process.env.PAYOUT_PROVIDER ?? "auto").trim().toLowerCase();
  if (payoutProvider === "paystack" || payoutProvider === "fonbnk") {
    return payoutProvider;
  }
  // "auto": prefer Fonbnk if configured, otherwise Paystack
  if (isFonbnkConfigured()) return "fonbnk";
  return "paystack";
}

const REQUIRED_ENV_VARS = [
  "SOLANA_RPC_URL",
  "SOLANA_NETWORK",
  "SOLANA_ESCROW_PROGRAM_ID",
  "SOLANA_PYTH_MINT",
] as const;

function isVapidConfigured(): boolean {
  return Boolean(process.env.VAPID_PUBLIC_KEY?.trim() && process.env.VAPID_PRIVATE_KEY?.trim());
}

function ensureVapidConfigured(): void {
  if (!isVapidConfigured()) return;
  try {
    setVapidDetails(
      (process.env.VAPID_SUBJECT || "mailto:hello@sendgifto.vercel.app") as string,
      process.env.VAPID_PUBLIC_KEY!,
      process.env.VAPID_PRIVATE_KEY!,
    );
  } catch (e) {
    // Ignore — web-push will throw on send if keys are invalid
  }
}
ensureVapidConfigured();

function missingRequiredEnvironmentVariables(): string[] {
  return REQUIRED_ENV_VARS.filter((name) => !process.env[name]?.trim());
}

function validateStartupEnvironment(): void {
  const missing = missingRequiredEnvironmentVariables();
  if (missing.length > 0) {
    console.warn(
      `Gifto API is missing required environment variables: ${missing.join(", ")}. ` +
        "Solana transfer features for these variables will fail until they are set.",
    );
  }
}

type RequestWithRawBody = Request & { rawBody?: Buffer };

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly missing: string[] = [],
  ) {
    super(message);
  }
}

app.disable("x-powered-by");
app.use(
  express.json({
    limit: "32kb",
    verify: (request, _response, body) => {
      const url = (request as Request).originalUrl;
      if (url.startsWith("/api/paystack/webhook") || url.startsWith("/api/fonbnk/webhook")) {
        (request as RequestWithRawBody).rawBody = Buffer.from(body);
      }
    },
  }),
);

const rateLimitWindows = new Map<string, { startedAt: number; count: number }>();
function rateLimit(limit: number, windowMs: number, bucket: string) {
  return (req: Request, res: Response, next: express.NextFunction) => {
    const now = Date.now();
    const key = `${req.ip || "unknown"}:${bucket}:${req.path.includes("verify-pin") ? "pin" : "api"}`;
    const current = rateLimitWindows.get(key);
    if (!current || now - current.startedAt >= windowMs) {
      rateLimitWindows.set(key, { startedAt: now, count: 1 });
      next();
      return;
    }
    if (current.count >= limit) {
      res.status(429).json({
        error: { code: "rate_limited", message: "Too many requests. Try again shortly." },
      });
      return;
    }
    current.count += 1;
    next();
  };
}

app.use("/api", rateLimit(300, 60_000, "api"));
app.use("/api/claims", rateLimit(120, 60_000, "claims"));

function assertDatabaseConfigured() {
  if (!process.env.DATABASE_URL?.trim()) {
    throw new ConfigurationError(["DATABASE_URL"]);
  }
}

function asTransferAsset(value: string): TransferAsset {
  if (value === "SOL" || value === "USDC" || value === "PYTH") return value;
  throw new HttpError(400, "invalid_asset", "Choose SOL, USDC, or PYTH.");
}

function expiryDate(expiry: string, now = Date.now()): Date {
  const durationMs =
    expiry === "24 hours"
      ? 24 * 60 * 60 * 1000
      : expiry === "3 days"
        ? 3 * 24 * 60 * 60 * 1000
        : expiry === "7 days"
          ? 7 * 24 * 60 * 60 * 1000
          : 0;
  if (!durationMs) throw new HttpError(400, "invalid_expiry", "Choose a supported gift expiry.");
  return new Date(now + durationMs);
}

function requirePinSecret(): string {
  const secret = process.env.PIN_HASH_SECRET?.trim();
  if (!secret || secret.length < 32) {
    throw new ConfigurationError(["PIN_HASH_SECRET (must contain at least 32 characters)"]);
  }
  return secret;
}

const quoteInput = z.object({
  senderWallet: z.string().min(32).max(44),
  asset: z.enum(["SOL", "USDC", "PYTH"]),
  amountGhs: z.number().finite().positive(),
});

const prepareInput = z
  .object({
    quoteId: z.string().uuid(),
    senderWallet: z.string().min(32).max(44),
    senderName: z.string().trim().min(1).max(80),
    recipientName: z.string().trim().min(1).max(80),
    message: z.string().max(500),
    expiry: z.enum(["24 hours", "3 days", "7 days"]),
    pinProtected: z.boolean(),
    pinCode: z
      .string()
      .regex(/^\d{4}$/)
      .optional(),
  })
  .superRefine((input, context) => {
    if (input.pinProtected && !input.pinCode) {
      context.addIssue({
        code: "custom",
        path: ["pinCode"],
        message: "A four-digit PIN is required.",
      });
    }
    if (!input.pinProtected && input.pinCode) {
      context.addIssue({
        code: "custom",
        path: ["pinCode"],
        message: "Do not send a PIN when PIN protection is disabled.",
      });
    }
  });

function parseWalletAddress(value: string) {
  try {
    return address(value);
  } catch {
    throw new HttpError(400, "invalid_wallet", "The connected wallet address is invalid.");
  }
}

type TokenAccountEntry = {
  account: {
    data: {
      parsed?: {
        info?: {
          mint?: string;
          tokenAmount?: { amount?: string };
        };
      };
    };
  };
};

type TokenAccountResult = { value: TokenAccountEntry[] };

function formatAtomicAmount(amount: bigint, decimals: number): string {
  const scale = 10n ** BigInt(decimals);
  const whole = (amount / scale).toString();
  const fraction = (amount % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}

const COINGECKO_CACHE_TTL_MS = 15_000;

interface CoinGeckoCacheEntry {
  expiresAt: number;
  prices: Record<TransferAsset, Prisma.Decimal>;
  rawPrices: Record<string, Record<string, number>>;
  updatedAt: string;
}

let coinGeckoCache: CoinGeckoCacheEntry | null = null;
let coinGeckoInFlight: Promise<CoinGeckoCacheEntry> | null = null;

function resolveDisplayCurrencies(): string[] {
  const raw = process.env.COINGECKO_DISPLAY_CURRENCIES?.trim();
  if (raw) {
    const currencies = raw
      .split(",")
      .map((c) => c.trim().toLowerCase())
      .filter((c) => c.length > 0);
    if (currencies.length > 0) return [...new Set(currencies)];
  }
  return DEFAULT_DISPLAY_CURRENCIES.split(",");
}

async function fetchCoinGeckoRawPrices(): Promise<{
  rawPrices: Record<string, Record<string, number>>;
  updatedAt: string;
}> {
  const apiKey = process.env.COINGECKO_API_KEY?.trim();
  const apiKeyHeader =
    process.env.COINGECKO_API_KEY_HEADER?.trim().toLowerCase() || DEFAULT_COINGECKO_API_KEY_HEADER;
  const baseUrl = process.env.COINGECKO_API_BASE_URL?.trim() || DEFAULT_COINGECKO_API_BASE_URL;
  const missing = [!apiKey ? "COINGECKO_API_KEY" : ""].filter(Boolean);
  if (missing.length) throw new ConfigurationError(missing);
  if (apiKeyHeader !== "x-cg-demo-api-key" && apiKeyHeader !== "x-cg-pro-api-key") {
    throw new ConfigurationError([
      "COINGECKO_API_KEY_HEADER must be x-cg-demo-api-key or x-cg-pro-api-key",
    ]);
  }

  let endpoint: URL;
  try {
    endpoint = new URL(`${baseUrl!.replace(/\/+$/, "")}/simple/price`);
  } catch {
    throw new ConfigurationError(["COINGECKO_API_BASE_URL must be a valid URL"]);
  }
  if (
    endpoint.protocol !== "https:" &&
    endpoint.hostname !== "localhost" &&
    endpoint.hostname !== "127.0.0.1"
  ) {
    throw new ConfigurationError(["COINGECKO_API_BASE_URL must use HTTPS"]);
  }
  endpoint.searchParams.set("ids", Object.values(COINGECKO_COIN_IDS).join(","));
  endpoint.searchParams.set("vs_currencies", resolveDisplayCurrencies().join(","));
  endpoint.searchParams.set("include_24hr_change", "true");
  endpoint.searchParams.set("include_24hr_vol", "true");

  let response: globalThis.Response;
  try {
    response = await fetch(endpoint, {
      headers: { [apiKeyHeader]: apiKey! },
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    throw new HttpError(
      502,
      "price_unavailable",
      "Could not retrieve a live token price. Try again.",
    );
  }
  if (!response.ok)
    throw new HttpError(
      502,
      "price_unavailable",
      "The live token price service returned an error.",
    );
  const body: unknown = await response.json().catch(() => null);
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new HttpError(502, "price_unavailable", "The live token price response was invalid.");
  }

  return {
    rawPrices: body as Record<string, Record<string, number>>,
    updatedAt: new Date().toISOString(),
  };
}

async function getCoinGeckoPrices(): Promise<CoinGeckoCacheEntry> {
  const now = Date.now();
  if (coinGeckoCache && coinGeckoCache.expiresAt > now) {
    return coinGeckoCache;
  }
  if (coinGeckoInFlight) return coinGeckoInFlight;

  coinGeckoInFlight = (async () => {
    const { rawPrices, updatedAt } = await fetchCoinGeckoRawPrices();
    const currencies = resolveDisplayCurrencies();
    const parsed = {} as Record<TransferAsset, Prisma.Decimal>;
    for (const asset of ["SOL", "USDC", "PYTH"] as const) {
      const coinId = COINGECKO_COIN_IDS[asset];
      const price = rawPrices[coinId];
      if (typeof price !== "object" || price === null || typeof price.ghs !== "number") {
        throw new HttpError(
          502,
          "price_unavailable",
          "The live token price is unavailable in Ghana cedis.",
        );
      }
      const value = new Prisma.Decimal(String(price.ghs));
      if (!value.isFinite() || value.lte(0))
        throw new HttpError(502, "price_unavailable", "The live token price was invalid.");
      parsed[asset] = value;
    }

    const entry: CoinGeckoCacheEntry = {
      expiresAt: Date.now() + COINGECKO_CACHE_TTL_MS,
      prices: parsed,
      rawPrices,
      updatedAt,
    };
    coinGeckoCache = entry;
    return entry;
  })().finally(() => {
    coinGeckoInFlight = null;
  });

  return coinGeckoInFlight;
}

async function getCoinGeckoPricesGhs(): Promise<Record<TransferAsset, Prisma.Decimal>> {
  const { prices } = await getCoinGeckoPrices();
  return prices;
}

async function getCoinGeckoPriceGhs(asset: TransferAsset): Promise<Prisma.Decimal> {
  const { prices } = await getCoinGeckoPrices();
  return prices[asset];
}

const COINGECKO_CHART_CACHE_TTL_MS = 5 * 60_000;
type MarketChartEntry = {
  expiresAt: number;
  insights: {
    source: string;
    updatedAt: string;
    assets: Record<
      "SOL" | "USDC",
      {
        priceGhs: number;
        priceUsd: number;
        change24hPct: number | null;
        volume24hGhs: number | null;
        sparklineGhs: number[];
        routeHealth: "Liquid" | "Volatile";
      }
    >;
  };
};
let marketChartCache: MarketChartEntry | null = null;
let marketChartInFlight: Promise<MarketChartEntry["insights"]> | null = null;

async function fetchCoinGecko7dSparklineGhs(coinId: string): Promise<number[]> {
  const apiKey = process.env.COINGECKO_API_KEY?.trim();
  const apiKeyHeader =
    process.env.COINGECKO_API_KEY_HEADER?.trim().toLowerCase() || DEFAULT_COINGECKO_API_KEY_HEADER;
  const baseUrl = process.env.COINGECKO_API_BASE_URL?.trim() || DEFAULT_COINGECKO_API_BASE_URL;
  if (!apiKey) throw new ConfigurationError(["COINGECKO_API_KEY"]);
  const endpoint = new URL(
    `${baseUrl.replace(/\/+$/, "")}/coins/${encodeURIComponent(coinId)}/market_chart`,
  );
  endpoint.searchParams.set("vs_currency", "usd");
  endpoint.searchParams.set("days", "7");

  const response = await fetch(endpoint, {
    headers: { [apiKeyHeader]: apiKey },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) return [];
  const body = (await response.json().catch(() => null)) as {
    prices?: Array<[number, number]>;
  } | null;
  const rawPoints = Array.isArray(body?.prices) ? body!.prices : [];
  if (rawPoints.length === 0) return [];
  const step = Math.max(1, Math.floor(rawPoints.length / 24));
  const sampled: number[] = [];
  for (let i = 0; i < rawPoints.length; i += step) {
    const val = rawPoints[i]?.[1];
    if (typeof val === "number" && Number.isFinite(val)) sampled.push(val);
  }
  const last = rawPoints[rawPoints.length - 1]?.[1];
  if (typeof last === "number" && Number.isFinite(last) && sampled[sampled.length - 1] !== last) {
    sampled.push(last);
  }
  return sampled;
}

async function getCoinGeckoMarketInsights(): Promise<MarketChartEntry["insights"]> {
  const now = Date.now();
  if (marketChartCache && marketChartCache.expiresAt > now) {
    return marketChartCache.insights;
  }
  if (marketChartInFlight) return marketChartInFlight;

  marketChartInFlight = (async () => {
    const [marketData, solSparkline, usdcSparkline] = await Promise.all([
      getCoinGeckoPrices(),
      fetchCoinGecko7dSparklineGhs(COINGECKO_COIN_IDS.SOL).catch(() => []),
      fetchCoinGecko7dSparklineGhs(COINGECKO_COIN_IDS.USDC).catch(() => []),
    ]);

    const buildAsset = (asset: "SOL" | "USDC", rawSparklineUsd: number[]) => {
      const raw = marketData.rawPrices[COINGECKO_COIN_IDS[asset]] || {};
      const priceGhs = Number(marketData.prices[asset].toString());
      const priceUsd = typeof raw.usd === "number" ? raw.usd : 0;
      const ghsPerUsd = priceUsd > 0 ? priceGhs / priceUsd : 0;
      const sparklineGhs =
        ghsPerUsd > 0 ? rawSparklineUsd.map((point) => Number((point * ghsPerUsd).toFixed(4))) : [];
      const change24hPct = typeof raw.ghs_24h_change === "number" ? raw.ghs_24h_change : null;
      const volume24hGhs = typeof raw.ghs_24h_vol === "number" ? raw.ghs_24h_vol : null;
      const routeHealth: "Liquid" | "Volatile" =
        change24hPct !== null && Math.abs(change24hPct) >= 5 ? "Volatile" : "Liquid";
      return { priceGhs, priceUsd, change24hPct, volume24hGhs, sparklineGhs, routeHealth };
    };

    const insights: MarketChartEntry["insights"] = {
      source: "CoinGecko",
      updatedAt: marketData.updatedAt,
      assets: {
        SOL: buildAsset("SOL", solSparkline),
        USDC: buildAsset("USDC", usdcSparkline),
      },
    };
    marketChartCache = { expiresAt: Date.now() + COINGECKO_CHART_CACHE_TTL_MS, insights };
    return insights;
  })().finally(() => {
    marketChartInFlight = null;
  });

  return marketChartInFlight;
}

app.get("/api/market-insights", async (_req, res, next) => {
  try {
    res.json(await getCoinGeckoMarketInsights());
  } catch (error) {
    next(error);
  }
});

app.get("/api/health", (_req, res) => {
  res.json({
    databaseConfigured: Boolean(process.env.DATABASE_URL?.trim()),
    solanaConfigured: Boolean(
      process.env.SOLANA_RPC_URL?.trim() &&
      process.env.SOLANA_NETWORK?.trim() &&
      process.env.SOLANA_ESCROW_PROGRAM_ID?.trim(),
    ),
    pythMintConfigured: Boolean(process.env.SOLANA_PYTH_MINT?.trim()),
    missingRequiredEnv: missingRequiredEnvironmentVariables(),
    network: process.env.SOLANA_NETWORK?.trim() || null,
  });
});

app.get("/api/rates", async (_req, res, next) => {
  try {
    const marketData = await getCoinGeckoPrices();
    const currencies = resolveDisplayCurrencies();
    const entries = await Promise.all(
      (["SOL", "USDC", "PYTH"] as const).map(async (asset) => {
        const priceGhs = marketData.prices[asset].toString();
        return [
          asset,
          { ghs: priceGhs, usd: marketData.rawPrices[COINGECKO_COIN_IDS[asset]]?.usd || "0" },
        ] as const;
      }),
    );
    const rates = Object.fromEntries(entries) as Record<
      TransferAsset,
      { ghs: string; usd: string }
    >;
    res.json({
      source: "CoinGecko",
      currency: "GHS",
      updatedAt: marketData.updatedAt,
      displayCurrencies: currencies,
      rates,
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/liquidity/status", async (_req, res, next) => {
  try {
    assertDatabaseConfigured();
    getSolanaRpcUrl();
    const treasuryWallet = getTreasuryAddress();

    const [pricesResult, paystackResult, solResult, obligationsAgg, settledAgg] = await Promise.all(
      [
        getCoinGeckoPricesGhs().then(
          (prices) => ({ ok: true as const, prices }),
          (error: unknown) => ({ ok: false as const, error }),
        ),
        getPaystackBalances().then(
          (balances) => ({ ok: true as const, balances }),
          (error: unknown) => ({ ok: false as const, error }),
        ),
        solanaRpcCall<{ value: number }>("getBalance", [
          treasuryWallet,
          { commitment: "confirmed" },
        ]).catch(() => ({ value: 0 })),
        prisma.transfer.aggregate({
          where: { status: { in: ["LOCKED", "CLAIMING", "ESCROW_SETTLED", "PAYOUT_INITIATED"] } },
          _sum: { amountGhs: true },
          _count: { _all: true },
        }),
        prisma.transfer.aggregate({
          where: {
            status: {
              in: ["ESCROW_SETTLED", "PAYOUT_INITIATED", "PAYOUT_FAILED", "COMPLETED", "PAID_OUT"],
            },
          },
          _sum: { amountGhs: true },
          _count: { _all: true },
        }),
      ],
    );

    let treasuryUsdcAtomic = 0n;
    let treasuryUsdcDecimals = 6;
    try {
      const usdcMint = getAssetMint("USDC");
      if (usdcMint) {
        const meta = await getMintMetadata(usdcMint);
        treasuryUsdcDecimals = meta.decimals;
        const tokenAccounts = await solanaRpcCall<TokenAccountResult>("getTokenAccountsByOwner", [
          treasuryWallet,
          { programId: meta.tokenProgramId },
          { commitment: "confirmed", encoding: "jsonParsed" },
        ]);
        treasuryUsdcAtomic = tokenAccounts.value.reduce((total, entry) => {
          const info = entry.account.data.parsed?.info;
          if (
            info?.mint === usdcMint &&
            typeof info.tokenAmount?.amount === "string" &&
            /^\d+$/.test(info.tokenAmount.amount)
          ) {
            return total + BigInt(info.tokenAmount.amount);
          }
          return total;
        }, 0n);
      }
    } catch {
      // Treasury may not have a USDC ATA yet; keep 0 balance cleanly.
    }

    const treasurySolStr = formatAtomicAmount(BigInt(Math.max(0, solResult.value || 0)), 9);
    const treasuryUsdcStr = formatAtomicAmount(treasuryUsdcAtomic, treasuryUsdcDecimals);
    const treasuryValueGhs = pricesResult.ok
      ? new Prisma.Decimal(treasurySolStr)
          .mul(pricesResult.prices.SOL)
          .add(new Prisma.Decimal(treasuryUsdcStr).mul(pricesResult.prices.USDC))
          .toFixed(2)
      : null;

    const ghsBalanceEntry = paystackResult.ok
      ? paystackResult.balances.find((entry) => entry.currency === "GHS")
      : null;
    const offRampBalanceGhs = ghsBalanceEntry ? (ghsBalanceEntry.balance / 100).toFixed(2) : null;
    const offRampError = paystackResult.ok
      ? null
      : paystackResult.error instanceof Error
        ? paystackResult.error.message
        : "Paystack balance unavailable.";

    const activeObligationsGhs = Number(obligationsAgg._sum.amountGhs || 0);
    const settledInflowGhs = Number(settledAgg._sum.amountGhs || 0);
    const offRampFloatNum = offRampBalanceGhs !== null ? Number(offRampBalanceGhs) : null;
    const rebalanceNeededGhs =
      offRampFloatNum !== null
        ? Math.max(0, activeObligationsGhs - offRampFloatNum).toFixed(2)
        : null;
    const coverageStatus =
      offRampFloatNum === null
        ? "unconfigured"
        : offRampFloatNum >= activeObligationsGhs
          ? "healthy"
          : "rebalance_needed";

    res.json({
      treasuryWallet,
      treasuryBalances: {
        sol: treasurySolStr,
        usdc: treasuryUsdcStr,
      },
      treasuryValueGhs,
      offRampBalanceGhs,
      offRampError,
      activeEscrowObligationsGhs: activeObligationsGhs.toFixed(2),
      activeEscrowCount: obligationsAgg._count._all,
      settledInflowGhs: settledInflowGhs.toFixed(2),
      settledCount: settledAgg._count._all,
      rebalanceNeededGhs,
      coverageStatus,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/wallets/:wallet/balances", async (req, res, next) => {
  try {
    const wallet = parseWalletAddress(req.params.wallet);
    getSolanaRpcUrl();

    const assets: TransferAsset[] = ["SOL", "USDC", "PYTH"];
    const pricesPromise = getCoinGeckoPricesGhs().then(
      (prices) => ({ ok: true as const, prices }),
      (error: unknown) => ({ ok: false as const, error }),
    );
    const pricesResult = await pricesPromise;

    // Fetch each asset balance independently so one failure doesn't kill the whole response.
    const balances: Array<{
      asset: TransferAsset;
      name: string;
      balance: string | null;
      priceGhs: string | null;
      valueGhs: string | null;
    }> = [];
    const errors: string[] = [];

    for (const asset of assets) {
      try {
        let mint: ReturnType<typeof getAssetMint>;
        let metadata: { decimals: number; tokenProgramId: string };
        if (asset === "SOL") {
          const solBalance = await solanaRpcCall<{ value: number }>("getBalance", [
            wallet,
            { commitment: "confirmed" },
          ]);
          if (!Number.isSafeInteger(solBalance.value) || solBalance.value < 0) {
            throw new HttpError(
              502,
              "invalid_balance",
              "Solana returned an invalid wallet balance.",
            );
          }
          const balanceStr = formatAtomicAmount(BigInt(solBalance.value), 9);
          balances.push({
            asset,
            name: "Solana",
            balance: balanceStr,
            priceGhs:
              pricesResult.ok && pricesResult.prices.SOL
                ? pricesResult.prices.SOL.toString()
                : null,
            valueGhs:
              pricesResult.ok && pricesResult.prices.SOL
                ? new Prisma.Decimal(balanceStr).mul(pricesResult.prices.SOL).toString()
                : null,
          });
          continue;
        }

        try {
          mint = getAssetMint(asset);
        } catch (error) {
          if (error instanceof ConfigurationError && asset === "PYTH") {
            continue;
          }
          throw error;
        }

        if (!mint) throw new ConfigurationError([`Mint configuration for ${asset}`]);

        try {
          metadata = await getMintMetadata(mint);
        } catch (error) {
          if (asset === "PYTH") {
            continue;
          }
          // Mint account not found on this cluster; return zero balance gracefully.
          balances.push({
            asset,
            name: "USD Coin",
            balance: "0",
            priceGhs:
              pricesResult.ok && pricesResult.prices[asset]
                ? pricesResult.prices[asset].toString()
                : null,
            valueGhs: null,
          });
          errors.push(
            `Mint metadata unavailable for ${asset}: ${error instanceof Error ? error.message : "unknown"}`,
          );
          continue;
        }

        // Fetch token accounts for this mint.
        try {
          const result = await solanaRpcCall<TokenAccountResult>("getTokenAccountsByOwner", [
            wallet,
            { programId: metadata.tokenProgramId },
            { commitment: "confirmed", encoding: "jsonParsed" },
          ]);
          const amount = result.value.reduce((total, entry) => {
            const info = entry.account.data.parsed?.info;
            if (
              !info ||
              typeof info.mint !== "string" ||
              typeof info.tokenAmount?.amount !== "string"
            ) {
              throw new HttpError(
                502,
                "invalid_token_balance",
                "Solana returned invalid token account data.",
              );
            }
            if (info.mint !== mint) return total;
            if (!/^\d+$/.test(info.tokenAmount.amount)) {
              throw new HttpError(
                502,
                "invalid_token_balance",
                "Solana returned an invalid token balance.",
              );
            }
            return total + BigInt(info.tokenAmount.amount);
          }, 0n);
          const balanceStr = formatAtomicAmount(amount, metadata.decimals);
          const price =
            pricesResult.ok && pricesResult.prices[asset] ? pricesResult.prices[asset] : null;
          balances.push({
            asset,
            name: asset === "USDC" ? "USD Coin" : "Pyth",
            balance: balanceStr,
            priceGhs: price ? price.toString() : null,
            valueGhs: price ? new Prisma.Decimal(balanceStr).mul(price).toString() : null,
          });
        } catch (error) {
          // RPC-level error for this asset — return zero balance with error note.
          balances.push({
            asset,
            name: asset === "USDC" ? "USD Coin" : "Pyth",
            balance: "0",
            priceGhs:
              pricesResult.ok && pricesResult.prices[asset]
                ? pricesResult.prices[asset].toString()
                : null,
            valueGhs: null,
          });
          errors.push(
            error instanceof HttpError
              ? error.message
              : error instanceof Error
                ? error.message
                : "unknown RPC error",
          );
        }
      } catch (error) {
        // Unexpected error for this asset — skip it.
        errors.push(
          error instanceof HttpError
            ? error.message
            : error instanceof Error
              ? error.message
              : "unknown error",
        );
      }
    }

    const totalValueGhs = balances.every((token) => token.valueGhs !== null)
      ? balances
          .reduce((total, token) => total.add(token.valueGhs!), new Prisma.Decimal(0))
          .toString()
      : balances.filter((token) => token.valueGhs !== null).length > 0
        ? balances
            .filter((token) => token.valueGhs !== null)
            .reduce((total, token) => total.add(token.valueGhs!), new Prisma.Decimal(0))
            .toString()
        : null;
    const pricedAssets = balances.filter((token) => token.valueGhs !== null).length;
    const unpricedAssets = balances
      .filter((token) => token.valueGhs === null)
      .map((token) => token.asset);

    res.json({
      address: wallet,
      tokens: balances,
      totalValueGhs,
      pricedAssets,
      unpricedAssets,
      pricingError: errors.length > 0 ? errors.join("; ") : null,
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/wallets/:wallet/transfers", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const senderWallet = parseWalletAddress(req.params.wallet);
    const transfers = await prisma.transfer.findMany({
      where: { senderWallet },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        asset: true,
        amountGhs: true,
        amountToken: true,
        status: true,
        expiresAt: true,
        createdAt: true,
        transactionSignature: true,
        escrowAddress: true,
        pinVerification: { select: { id: true } },
        statusEvents: {
          orderBy: { createdAt: "desc" },
          take: 8,
          select: { toStatus: true, createdAt: true },
        },
      },
    });
    res.json({
      transfers: transfers.map((transfer) => ({
        id: transfer.id,
        asset: transfer.asset,
        amountGhs: transfer.amountGhs.toString(),
        amountToken: transfer.amountToken.toString(),
        status: transfer.status,
        expiresAt: transfer.expiresAt.toISOString(),
        createdAt: transfer.createdAt.toISOString(),
        transactionSignature: transfer.transactionSignature,
        escrowAddress: transfer.escrowAddress,
        pinProtected: Boolean(transfer.pinVerification),
        statusEvents: transfer.statusEvents.map((event) => ({
          toStatus: event.toStatus,
          createdAt: event.createdAt.toISOString(),
        })),
      })),
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/wallets/:wallet/feedback/challenge", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const walletAddress = parseWalletAddress(req.params.wallet);
    const nonce = randomBytes(32).toString("base64url");
    await prisma.walletAuthChallenge.create({
      data: {
        walletAddress,
        nonceHash: hashClaimToken(nonce),
        expiresAt: new Date(Date.now() + 5 * 60_000),
      },
    });
    res.set("Cache-Control", "no-store").json({
      nonce,
      message: createWalletFeedbackMessage(walletAddress, nonce),
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/wallets/:wallet/feedback/access", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const walletAddress = parseWalletAddress(req.params.wallet);
    const input = z
      .object({
        nonce: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
        signature: z.string().regex(/^[A-Za-z0-9+/]{86}==$/),
      })
      .safeParse(req.body);
    if (!input.success)
      throw new HttpError(400, "invalid_signature", "A valid wallet signature is required.");

    const nonceHash = hashClaimToken(input.data.nonce);
    const challenge = await prisma.walletAuthChallenge.findFirst({
      where: {
        walletAddress,
        nonceHash,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    const message = createWalletFeedbackMessage(walletAddress, input.data.nonce);
    if (!challenge || !verifyWalletMessageSignature(walletAddress, message, input.data.signature)) {
      throw new HttpError(
        401,
        "invalid_signature",
        "Wallet signature verification failed. Request a new challenge and try again.",
      );
    }

    const consumed = await prisma.walletAuthChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null, expiresAt: { gt: new Date() } },
      data: { consumedAt: new Date() },
    });
    if (consumed.count !== 1)
      throw new HttpError(401, "invalid_signature", "This wallet challenge has already been used.");

    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + WALLET_FEEDBACK_SESSION_MILLISECONDS);
    await prisma.walletAccessSession.create({
      data: { walletAddress, tokenHash: hashClaimToken(token), expiresAt },
    });
    const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
    const cookiePath = `/api/wallets/${encodeURIComponent(walletAddress)}/feedback`;
    res.append(
      "Set-Cookie",
      `${walletFeedbackCookieName(walletAddress)}=${token}; HttpOnly; SameSite=Strict; Path=${cookiePath}; Max-Age=${WALLET_FEEDBACK_SESSION_MILLISECONDS / 1000}${secure}`,
    );
    res
      .set("Cache-Control", "no-store")
      .json({ authorized: true, expiresAt: expiresAt.toISOString() });
  } catch (error) {
    next(error);
  }
});

app.get("/api/wallets/:wallet/feedback", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const walletAddress = parseWalletAddress(req.params.wallet);
    const cookieName = walletFeedbackCookieName(walletAddress);
    const cookie = req.headers.cookie
      ?.split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${cookieName}=`));
    const token = cookie ? cookie.slice(cookieName.length + 1) : "";
    const session = token
      ? await prisma.walletAccessSession.findFirst({
          where: { walletAddress, tokenHash: hashClaimToken(token), expiresAt: { gt: new Date() } },
        })
      : null;
    if (!session)
      throw new HttpError(
        401,
        "wallet_signature_required",
        "Sign a message to view private gift feedback.",
      );

    const transfers = await prisma.transfer.findMany({
      where: { senderWallet: walletAddress, feedback: { isNot: null } },
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: {
        id: true,
        recipientName: true,
        feedback: { select: { message: true, reaction: true, rating: true, updatedAt: true } },
      },
    });
    res.set("Cache-Control", "no-store").json({
      feedback: transfers.flatMap((transfer) =>
        transfer.feedback
          ? [
              {
                transferId: transfer.id,
                recipientName: transfer.recipientName,
                message: transfer.feedback.message,
                reaction: transfer.feedback.reaction,
                rating: transfer.feedback.rating,
                updatedAt: transfer.feedback.updatedAt.toISOString(),
              },
            ]
          : [],
      ),
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/quotes", async (req, res, next) => {
  try {
    const input = quoteInput.safeParse(req.body);
    if (!input.success)
      throw new HttpError(400, "invalid_quote", "Enter a valid wallet, token, and GHS amount.");
    assertDatabaseConfigured();
    const asset = asTransferAsset(input.data.asset);
    const senderWallet = parseWalletAddress(input.data.senderWallet);
    getSolanaRpcUrl();
    const mint = getAssetMint(asset);
    const decimals = mint ? (await getMintMetadata(mint)).decimals : 9;
    const priceGhs = await getCoinGeckoPriceGhs(asset);
    const amountGhs = new Prisma.Decimal(String(input.data.amountGhs));
    const amountToken = amountGhs
      .div(priceGhs)
      .toDecimalPlaces(decimals, Prisma.Decimal.ROUND_DOWN);
    const amountAtomic = BigInt(amountToken.mul(new Prisma.Decimal(10).pow(decimals)).toFixed(0));
    if (amountAtomic <= 0n)
      throw new HttpError(400, "amount_too_small", "The amount is too small for this token.");

    const expiresAt = new Date(Date.now() + 120_000);
    const quote = await prisma.quote.create({
      data: {
        senderWallet,
        asset,
        amountGhs,
        tokenPriceGhs: priceGhs,
        amountToken,
        amountAtomic,
        expiresAt,
      },
    });

    res.json({
      id: quote.id,
      asset,
      amountGhs: quote.amountGhs.toString(),
      tokenPriceGhs: quote.tokenPriceGhs.toString(),
      amountToken: quote.amountToken.toString(),
      amountAtomic: quote.amountAtomic.toString(),
      tokenDecimals: decimals,
      expiresAt: quote.expiresAt.toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/transfers/prepare", async (req, res, next) => {
  try {
    const input = prepareInput.safeParse(req.body);
    if (!input.success)
      throw new HttpError(
        400,
        "invalid_transfer",
        "Check the gift details and PIN, then try again.",
      );
    assertDatabaseConfigured();
    const senderWallet = parseWalletAddress(input.data.senderWallet);
    const now = new Date();
    const quote = await prisma.quote.findFirst({
      where: {
        id: input.data.quoteId,
        senderWallet,
        consumedAt: null,
        expiresAt: { gt: now },
      },
    });
    if (!quote)
      throw new HttpError(
        409,
        "quote_expired",
        "Your quote has expired. Get a fresh quote before signing.",
      );

    const expiry = expiryDate(input.data.expiry);
    const claimToken = createClaimToken();
    const claimTokenHash = hashClaimToken(claimToken);
    const pinSecret = input.data.pinProtected ? requirePinSecret() : "";
    const pinRecord = input.data.pinProtected
      ? await hashPin(input.data.pinCode!, pinSecret)
      : null;
    const chainGiftId = randomBytes(32).toString("hex");
    const giftIdBytes = Buffer.from(chainGiftId, "hex");
    let instructionBundle;
    try {
      instructionBundle = await buildLockInstruction({
        sender: address(senderWallet),
        asset: quote.asset,
        amountAtomic: quote.amountAtomic,
        expiresAt: expiry,
        giftId: giftIdBytes,
      });
    } catch (buildError) {
      if (
        buildError instanceof Error &&
        /no associated .* token account/i.test(buildError.message)
      ) {
        throw new HttpError(
          400,
          "wallet_no_token_account",
          `The connected wallet has no associated ${quote.asset} token account. Fund the wallet and create a token account first.`,
        );
      }
      throw buildError;
    }
    const transferId = randomUUID();

    await prisma.$transaction(async (transaction) => {
      const consumed = await transaction.quote.updateMany({
        where: {
          id: quote.id,
          senderWallet,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1)
        throw new HttpError(
          409,
          "quote_expired",
          "Your quote has expired. Get a fresh quote before signing.",
        );

      await transaction.transfer.create({
        data: {
          id: transferId,
          senderWallet,
          senderName: input.data.senderName,
          recipientName: input.data.recipientName,
          message: input.data.message || null,
          asset: quote.asset,
          amountGhs: quote.amountGhs,
          amountToken: quote.amountToken,
          amountAtomic: quote.amountAtomic,
          mintAddress: instructionBundle.mintAddress,
          escrowAddress: instructionBundle.escrowAddress,
          chainGiftId,
          expiresAt: expiry,
          claimToken: {
            create: {
              tokenHash: claimTokenHash,
              expiresAt: expiry,
            },
          },
          ...(pinRecord
            ? {
                pinVerification: {
                  create: {
                    pinHash: pinRecord.hash,
                    salt: pinRecord.salt,
                  },
                },
              }
            : {}),
          statusEvents: {
            create: {
              toStatus: "PREPARING",
              reason: "Sender requested a wallet-signed escrow lock.",
            },
          },
        },
      });
    });

    res.status(201).json({
      transferId,
      claimToken,
      ...(input.data.pinProtected ? { pinCode: input.data.pinCode } : {}),
      escrowAddress: instructionBundle.escrowAddress,
      expiresAt: expiry.toISOString(),
      instruction: {
        programAddress: instructionBundle.programAddress,
        accounts: instructionBundle.accounts,
        data: instructionBundle.data,
      },
    });
  } catch (error) {
    next(error);
  }
});

const confirmInput = z.object({
  transactionSignature: z
    .string()
    .min(80)
    .max(90)
    .regex(/^[1-9A-HJ-NP-Za-km-z]+$/),
});

app.post("/api/transfers/:transferId/confirm", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const input = confirmInput.safeParse(req.body);
    if (!input.success)
      throw new HttpError(400, "invalid_signature", "The Solana transaction signature is invalid.");
    const transfer = await prisma.transfer.findUnique({ where: { id: req.params.transferId } });
    if (!transfer) throw new HttpError(404, "transfer_not_found", "Gift transfer not found.");

    // Idempotency: if already locked with the same signature, return success immediately.
    if (
      transfer.status === "LOCKED" &&
      transfer.transactionSignature === input.data.transactionSignature
    ) {
      res.json({
        transferId: transfer.id,
        status: "LOCKED",
        transactionSignature: transfer.transactionSignature,
        escrowAddress: transfer.escrowAddress,
        alreadyConfirmed: true,
      });
      return;
    }

    // If already locked with a different signature, return conflict.
    if (transfer.status === "LOCKED") {
      throw new HttpError(
        409,
        "transfer_conflicting_signature",
        "This transfer is already confirmed with a different transaction signature.",
      );
    }

    // If not in a confirmable state, return clear error.
    if (transfer.status !== "PREPARING" || !transfer.escrowAddress) {
      throw new HttpError(
        409,
        "transfer_not_preparing",
        `Transfer is in '${transfer.status}' state and cannot be confirmed.`,
      );
    }

    // Poll for signature confirmation with longer timeout and retries.
    let signatureStatus: { err: unknown; confirmationStatus: string | null } | null = null;
    for (let attempt = 0; attempt < 12; attempt++) {
      const signatureResult = await solanaRpcCall<{
        value: Array<null | { err: unknown; confirmationStatus: string | null }>;
      }>("getSignatureStatuses", [
        [input.data.transactionSignature],
        { searchTransactionHistory: true },
      ]);
      signatureStatus = signatureResult.value?.[0] ?? null;
      if (
        signatureStatus?.err ||
        ["confirmed", "finalized"].includes(signatureStatus?.confirmationStatus || "")
      ) {
        break;
      }
      if (attempt < 11) await new Promise((resolve) => setTimeout(resolve, 700));
    }
    if (
      !signatureStatus ||
      signatureStatus.err ||
      !["confirmed", "finalized"].includes(signatureStatus.confirmationStatus || "")
    ) {
      throw new HttpError(
        409,
        "transaction_unconfirmed",
        "The escrow transaction is not yet confirmed on Devnet. Please wait and try again.",
      );
    }

    const rpcUrl = getSolanaRpcUrl();
    const txResponse = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "getTransaction",
        params: [
          input.data.transactionSignature,
          {
            commitment: "confirmed",
            encoding: "json",
            maxSupportedTransactionVersion: 1,
          },
        ],
      }),
    });
    if (!txResponse.ok)
      throw new HttpError(
        502,
        "transaction_lookup_failed",
        "Could not verify the transaction on Solana.",
      );
    const transactionResult = (await txResponse.json()) as {
      error?: { message?: string } | null;
      result?: {
        meta?: { err?: unknown } | null;
        transaction?: { message?: { accountKeys?: Array<string | { pubkey?: string }> } };
      } | null;
    };
    if (transactionResult.error) {
      throw new HttpError(
        502,
        "transaction_lookup_failed",
        transactionResult.error.message || "Could not verify the transaction on Solana.",
      );
    }
    const transaction = transactionResult.result;
    if (!transaction || transaction.meta?.err) {
      throw new HttpError(
        409,
        "transaction_failed",
        "The escrow transaction failed on Solana (reverted on-chain). The funds remain in your wallet.",
      );
    }
    const keys = transaction.transaction?.message?.accountKeys || [];
    const keyAddresses = keys.map((key) => (typeof key === "string" ? key : key.pubkey || ""));
    const programId = getProgramId();
    if (
      !keyAddresses.includes(programId) ||
      !keyAddresses.includes(transfer.senderWallet) ||
      !keyAddresses.includes(transfer.escrowAddress)
    ) {
      throw new HttpError(
        409,
        "transaction_mismatch",
        "The transaction does not match this escrow.",
      );
    }

    const accountResult = await solanaRpcCall<{
      value: null | { owner: string; data: [string, string] };
    }>("getAccountInfo", [transfer.escrowAddress, { commitment: "confirmed", encoding: "base64" }]);
    if (!accountResult.value)
      throw new HttpError(
        409,
        "escrow_missing",
        "The escrow account was not created by this transaction.",
      );
    const valid = validateLockedEscrow({
      accountData: Buffer.from(accountResult.value.data[0], "base64"),
      owner: accountResult.value.owner,
      expectedOwner: programId,
      expectedSender: address(transfer.senderWallet),
      expectedGiftId: Buffer.from(transfer.chainGiftId, "hex"),
      expectedAmount: transfer.amountAtomic,
      expectedMint: transfer.mintAddress ? address(transfer.mintAddress) : null,
    });
    if (!valid)
      throw new HttpError(409, "escrow_mismatch", "The on-chain escrow does not match this gift.");

    // Idempotent update: use upsert-like logic - only update if still PREPARING.
    const updated = await prisma.transfer.updateMany({
      where: { id: transfer.id, status: "PREPARING" },
      data: {
        status: "LOCKED",
        transactionSignature: input.data.transactionSignature,
      },
    });
    if (updated.count !== 1) {
      // Re-fetch to check current state and return appropriate response.
      const current = await prisma.transfer.findUnique({ where: { id: transfer.id } });
      if (
        current?.status === "LOCKED" &&
        current.transactionSignature === input.data.transactionSignature
      ) {
        res.json({
          transferId: current.id,
          status: "LOCKED",
          transactionSignature: current.transactionSignature,
          escrowAddress: current.escrowAddress,
          alreadyConfirmed: true,
        });
        return;
      }
      if (
        current?.status === "LOCKED" &&
        current.transactionSignature !== input.data.transactionSignature
      ) {
        throw new HttpError(
          409,
          "transfer_conflicting_signature",
          "This transfer is already confirmed with a different transaction signature.",
        );
      }
      throw new HttpError(
        409,
        "transfer_state_changed",
        "Transfer state changed during confirmation. Please refresh and try again.",
      );
    }
    await prisma.transferStatusEvent.create({
      data: {
        transferId: transfer.id,
        fromStatus: "PREPARING",
        toStatus: "LOCKED",
        reason: "The on-chain escrow was verified on Devnet.",
      },
    });

    res.json({
      transferId: transfer.id,
      status: "LOCKED",
      transactionSignature: input.data.transactionSignature,
      escrowAddress: transfer.escrowAddress,
      alreadyConfirmed: false,
    });
  } catch (error) {
    next(error);
  }
});

const reclaimPrepareInput = z.object({
  senderWallet: z.string().min(32).max(44),
});

app.post("/api/transfers/:transferId/reclaim/prepare", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const input = reclaimPrepareInput.safeParse(req.body);
    if (!input.success) {
      throw new HttpError(400, "invalid_wallet", "The connected wallet address is invalid.");
    }
    const senderWallet = parseWalletAddress(input.data.senderWallet);
    const transfer = await prisma.transfer.findUnique({ where: { id: req.params.transferId } });
    if (!transfer) throw new HttpError(404, "transfer_not_found", "Gift transfer not found.");
    if (transfer.senderWallet !== senderWallet) {
      throw new HttpError(
        403,
        "unauthorized",
        "Only the original sender wallet can reclaim this gift.",
      );
    }
    if (transfer.status === "REFUNDED") {
      throw new HttpError(409, "already_refunded", "This gift has already been reclaimed.");
    }
    if (transfer.status !== "LOCKED") {
      throw new HttpError(409, "cannot_reclaim", "Only unclaimed locked gifts can be reclaimed.");
    }
    if (transfer.expiresAt.getTime() > Date.now()) {
      throw new HttpError(
        409,
        "not_expired",
        "This gift cannot be reclaimed until its expiry time has passed.",
      );
    }

    const giftIdBytes = Buffer.from(transfer.chainGiftId, "hex");
    const instruction = await buildRefundInstruction({
      sender: address(senderWallet),
      asset: transfer.asset,
      giftId: giftIdBytes,
    });

    res.json({
      transferId: transfer.id,
      escrowAddress: instruction.escrowAddress,
      instruction: {
        programAddress: instruction.programAddress,
        accounts: instruction.accounts,
        data: instruction.data,
      },
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/transfers/:transferId/reclaim/confirm", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const input = confirmInput.safeParse(req.body);
    if (!input.success) {
      throw new HttpError(400, "invalid_signature", "The Solana transaction signature is invalid.");
    }
    const transfer = await prisma.transfer.findUnique({ where: { id: req.params.transferId } });
    if (!transfer) throw new HttpError(404, "transfer_not_found", "Gift transfer not found.");
    if (transfer.status === "REFUNDED") {
      res.json({
        transferId: transfer.id,
        status: "REFUNDED",
        transactionSignature: input.data.transactionSignature,
      });
      return;
    }
    if (transfer.status !== "LOCKED" || !transfer.escrowAddress) {
      throw new HttpError(
        409,
        "cannot_reclaim",
        "This transfer is not eligible for reclaim confirmation.",
      );
    }

    let signatureStatus: { err: unknown; confirmationStatus: string | null } | null = null;
    for (let attempt = 0; attempt < 6; attempt++) {
      const signatureResult = await solanaRpcCall<{
        value: Array<null | { err: unknown; confirmationStatus: string | null }>;
      }>("getSignatureStatuses", [
        [input.data.transactionSignature],
        { searchTransactionHistory: true },
      ]);
      signatureStatus = signatureResult.value?.[0] ?? null;
      if (
        signatureStatus?.err ||
        ["confirmed", "finalized"].includes(signatureStatus?.confirmationStatus || "")
      ) {
        break;
      }
      if (attempt < 5) await new Promise((resolve) => setTimeout(resolve, 700));
    }
    if (
      !signatureStatus ||
      signatureStatus.err ||
      !["confirmed", "finalized"].includes(signatureStatus.confirmationStatus || "")
    ) {
      throw new HttpError(
        409,
        "transaction_unconfirmed",
        "The reclaim transaction is not confirmed on Devnet yet.",
      );
    }

    const rpcUrl = getSolanaRpcUrl();
    const txResponse = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "getTransaction",
        params: [
          input.data.transactionSignature,
          { commitment: "confirmed", encoding: "json", maxSupportedTransactionVersion: 1 },
        ],
      }),
    });
    if (!txResponse.ok) {
      throw new HttpError(
        502,
        "transaction_lookup_failed",
        "Could not verify the reclaim transaction on Solana.",
      );
    }
    const txPayload = (await txResponse.json()) as {
      error?: { message?: string } | null;
      result?: {
        meta?: { err?: unknown } | null;
        transaction?: { message?: { accountKeys?: Array<string | { pubkey?: string }> } };
      } | null;
    };
    if (txPayload.error) {
      throw new HttpError(
        502,
        "transaction_lookup_failed",
        txPayload.error.message || "Could not verify the reclaim transaction on Solana.",
      );
    }
    const transaction = txPayload.result;
    if (!transaction || transaction.meta?.err) {
      throw new HttpError(409, "transaction_failed", "The reclaim transaction failed on Solana.");
    }
    const keys = transaction.transaction?.message?.accountKeys || [];
    const keyAddresses = keys.map((key) => (typeof key === "string" ? key : key.pubkey || ""));
    const programId = getProgramId();
    if (
      !keyAddresses.includes(programId) ||
      !keyAddresses.includes(transfer.senderWallet) ||
      !keyAddresses.includes(transfer.escrowAddress)
    ) {
      throw new HttpError(
        409,
        "transaction_mismatch",
        "The transaction does not match this gift escrow.",
      );
    }

    const escrowAccount = await solanaRpcCall<{ value: null | { owner: string } }>(
      "getAccountInfo",
      [transfer.escrowAddress, { commitment: "confirmed", encoding: "base64" }],
    );
    if (escrowAccount.value !== null) {
      throw new HttpError(409, "escrow_still_open", "The escrow account is still open on Devnet.");
    }

    const updated = await prisma.transfer.updateMany({
      where: { id: transfer.id, status: "LOCKED" },
      data: { status: "REFUNDED" },
    });
    if (updated.count === 1) {
      await prisma.transferStatusEvent.create({
        data: {
          transferId: transfer.id,
          fromStatus: "LOCKED",
          toStatus: "REFUNDED",
          reason: `Sender reclaimed expired escrow on Devnet (${input.data.transactionSignature}).`,
        },
      });
    }

    res.json({
      transferId: transfer.id,
      status: "REFUNDED",
      transactionSignature: input.data.transactionSignature,
    });
  } catch (error) {
    next(error);
  }
});

function claimError(res: Response, status: number, code: string, message: string) {
  res.status(status).json({ error: { code, message } });
}

function claimSessionCookieName(slug: string): string {
  return `gifto_claim_${hashClaimToken(slug).slice(0, 12)}`;
}

function walletFeedbackCookieName(walletAddress: string): string {
  return `gifto_feedback_${hashClaimToken(walletAddress).slice(0, 12)}`;
}

function readClaimSession(req: Request, slug: string): string | null {
  const name = claimSessionCookieName(slug);
  const entry = req.headers.cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return entry ? entry.slice(name.length + 1) : null;
}

function setClaimSessionCookie(res: Response, slug: string, token: string): void {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.append(
    "Set-Cookie",
    `${claimSessionCookieName(slug)}=${token}; HttpOnly; SameSite=Strict; Path=/api/claims/${encodeURIComponent(slug)}; Max-Age=${CLAIM_SESSION_MILLISECONDS / 1000}${secure}`,
  );
}

async function requirePinClaimSession(
  req: Request,
  slug: string,
  transferId: string,
  hasPin: boolean,
): Promise<void> {
  if (!hasPin) return;
  const token = readClaimSession(req, slug);
  if (!token) throw new HttpError(401, "pin_required", "Verify the gift PIN before continuing.");
  const session = await prisma.claimSession.findFirst({
    where: {
      transferId,
      tokenHash: hashClaimToken(token),
      expiresAt: { gt: new Date() },
    },
  });
  if (!session)
    throw new HttpError(401, "pin_required", "Verify the gift PIN again before continuing.");
}

async function findClaim(slug: string) {
  return prisma.claimToken.findUnique({
    where: { tokenHash: hashClaimToken(slug) },
    include: { transfer: { include: { pinVerification: true } } },
  });
}

function getPayoutState(payout: {
  status: string;
  providerReference: string | null;
  updatedAt: Date;
}) {
  if (payout.status === "COMPLETED") {
    return {
      state: "paid" as const,
      transactionReference: payout.providerReference || undefined,
      paidAt: payout.updatedAt.toISOString(),
    };
  }
  if (payout.status === "FAILED") return { state: "failed" as const };
  return { state: "sending" as const, transactionReference: payout.providerReference || undefined };
}

function summarizeFonbnkOrder(order: FonbnkOrder) {
  return {
    orderId: order.id,
    status: order.status,
    depositCurrencyCode: order.depositCurrencyCode || "SOLANA_USDC",
    depositAmount: order.depositAmount,
    payoutCurrencyCode: order.payoutCurrencyCode || "GHS",
    payoutAmount: order.payoutAmount,
    expiresAt: order.expiresAt,
    depositInstructions: order.depositInstructions,
  };
}

async function fetchFonbnkOrderSummary(payout: {
  provider: string;
  providerReference: string | null;
  idempotencyKey: string;
}) {
  if (payout.provider !== "fonbnk" || !payout.providerReference) return undefined;
  try {
    return summarizeFonbnkOrder(await getFonbnkOrder(payout.idempotencyKey));
  } catch {
    return undefined;
  }
}

app.get("/api/claims/:slug", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const claim = await findClaim(req.params.slug);
    if (!claim) return claimError(res, 404, "invalid", "Gift not found.");
    const transfer = claim.transfer;
    const visibleStatuses = [
      "LOCKED",
      "CLAIMING",
      "ESCROW_SETTLED",
      "PAYOUT_INITIATED",
      "PAYOUT_FAILED",
      "COMPLETED",
      "CLAIMED",
      "PAYOUT_PENDING",
      "PAID_OUT",
    ];
    if (!visibleStatuses.includes(transfer.status)) {
      return claimError(res, 404, "invalid", "Gift not found.");
    }
    const expired = transfer.status === "LOCKED" && transfer.expiresAt.getTime() <= Date.now();
    const claimed = [
      "PAYOUT_INITIATED",
      "COMPLETED",
      "CLAIMED",
      "PAYOUT_PENDING",
      "PAID_OUT",
    ].includes(transfer.status);
    const address = transfer.senderWallet;
    res.json({
      id: transfer.id,
      senderName: transfer.senderName || `${address.slice(0, 4)}…${address.slice(-4)}`,
      recipientName: transfer.recipientName,
      message: transfer.message || "",
      grossAmountGHS: Number(transfer.amountGhs),
      status: expired ? "expired" : claimed ? "claimed" : "available",
      hasPin: Boolean(transfer.pinVerification),
      expiresAt: transfer.expiresAt.toISOString(),
      createdAt: transfer.createdAt.toISOString(),
      claimedAt: claimed ? transfer.updatedAt.toISOString() : undefined,
      reference: transfer.id,
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/claims/:slug/quote", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const claim = await findClaim(req.params.slug);
    if (!claim) return claimError(res, 404, "invalid", "Gift not found.");
    const { transfer } = claim;
    if (!["LOCKED", "CLAIMING", "ESCROW_SETTLED", "PAYOUT_FAILED"].includes(transfer.status)) {
      return claimError(
        res,
        409,
        "claimed",
        "This gift is already being paid or has been collected.",
      );
    }
    if (transfer.status === "LOCKED" && transfer.expiresAt.getTime() <= Date.now()) {
      return claimError(res, 410, "expired", "This gift has expired.");
    }
    const breakdown = calcFee(Number(transfer.amountGhs));
    const net = Math.round(breakdown.net);
    const fee = Math.round((breakdown.gross - net) * 100) / 100;
    res.json({
      gross: breakdown.gross,
      fee,
      net,
      deliveryCost: 0,
      feesDeductedFromGift: true,
      expiresAt: Date.now() + 120_000,
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/claims/:slug/verify-pin", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const input = z.object({ pin: z.string().regex(/^\d{4}$/) }).safeParse(req.body);
    if (!input.success) return claimError(res, 400, "pin", "Enter the four-digit gift PIN.");
    const claim = await findClaim(req.params.slug);
    if (
      !claim ||
      !["LOCKED", "CLAIMING", "ESCROW_SETTLED", "PAYOUT_FAILED"].includes(claim.transfer.status) ||
      (claim.transfer.status === "LOCKED" && claim.transfer.expiresAt.getTime() <= Date.now())
    ) {
      return claimError(res, 404, "invalid", "Gift not found or no longer available.");
    }
    const pinRecord = claim.transfer.pinVerification;
    if (!pinRecord) return claimError(res, 400, "pin", "This gift does not require a PIN.");
    if (pinRecord.lockedUntil && pinRecord.lockedUntil.getTime() > Date.now()) {
      return claimError(res, 429, "pin", "Too many incorrect attempts. Try again later.");
    }

    const attempt = await prisma.pinVerification.updateMany({
      where: {
        id: pinRecord.id,
        failedAttempts: { lt: MAX_PIN_ATTEMPTS },
        OR: [{ lockedUntil: null }, { lockedUntil: { lte: new Date() } }],
      },
      data: { failedAttempts: { increment: 1 } },
    });
    if (attempt.count !== 1)
      return claimError(res, 429, "pin", "Too many incorrect attempts. Try again later.");
    const updatedPin = await prisma.pinVerification.findUniqueOrThrow({
      where: { id: pinRecord.id },
    });
    const valid = await verifyPin(
      input.data.pin,
      updatedPin.salt,
      updatedPin.pinHash,
      requirePinSecret(),
    );
    if (!valid) {
      if (updatedPin.failedAttempts >= MAX_PIN_ATTEMPTS) {
        await prisma.pinVerification.update({
          where: { id: pinRecord.id },
          data: { lockedUntil: new Date(Date.now() + PIN_LOCK_MINUTES * 60_000) },
        });
      }
      return claimError(res, 401, "pin", "That PIN is incorrect.");
    }
    await prisma.pinVerification.update({
      where: { id: pinRecord.id },
      data: { failedAttempts: 0, lockedUntil: null },
    });
    const sessionToken = randomBytes(32).toString("base64url");
    await prisma.claimSession.create({
      data: {
        transferId: claim.transfer.id,
        tokenHash: hashClaimToken(sessionToken),
        expiresAt: new Date(Date.now() + CLAIM_SESSION_MILLISECONDS),
      },
    });
    setClaimSessionCookie(res, req.params.slug, sessionToken);
    res.json({ verified: true });
  } catch (error) {
    next(error);
  }
});

function statusTime(transfer: {
  transferred_at?: string | null;
  transferredAt?: string | null;
  updatedAt?: string;
  updated_at?: string;
  createdAt?: string;
  created_at?: string;
}): Date {
  const timestamp =
    transfer.transferred_at ||
    transfer.transferredAt ||
    transfer.updatedAt ||
    transfer.updated_at ||
    transfer.createdAt ||
    transfer.created_at;
  const parsed = timestamp ? new Date(timestamp) : new Date();
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

async function getSignatureStatus(signature: string) {
  const result = await solanaRpcCall<{
    value: Array<null | { err: unknown; confirmationStatus: string | null }>;
  }>("getSignatureStatuses", [[signature], { searchTransactionHistory: true }]);
  return result.value?.[0] || null;
}

async function markEscrowSettled(transferId: string, signature: string): Promise<void> {
  await prisma.$transaction(async (transaction) => {
    const current = await transaction.transfer.findUnique({ where: { id: transferId } });
    if (
      !current ||
      current.status === "ESCROW_SETTLED" ||
      current.status === "PAYOUT_INITIATED" ||
      current.status === "COMPLETED"
    )
      return;
    if (current.status !== "CLAIMING" || current.settlementSignature !== signature) {
      throw new HttpError(
        409,
        "claim_state_changed",
        "The gift claim changed while escrow settlement was processing.",
      );
    }
    await transaction.transfer.update({
      where: { id: transferId },
      data: {
        status: "ESCROW_SETTLED",
        settledAt: new Date(),
        settlementTransaction: null,
        settlementLastValidBlockHeight: null,
      },
    });
    await transaction.transferStatusEvent.create({
      data: {
        transferId,
        fromStatus: "CLAIMING",
        toStatus: "ESCROW_SETTLED",
        reason: "Solana escrow release to the configured treasury was confirmed.",
      },
    });
  });
}

async function settleEscrow(transferId: string): Promise<void> {
  let transfer = await prisma.transfer.findUnique({ where: { id: transferId } });
  if (!transfer) throw new HttpError(404, "gift_not_found", "Gift not found.");
  if (
    ["ESCROW_SETTLED", "PAYOUT_INITIATED", "COMPLETED", "PAYOUT_FAILED"].includes(transfer.status)
  )
    return;
  if (transfer.status !== "CLAIMING" || !transfer.escrowAddress) {
    throw new HttpError(409, "claim_state_changed", "This gift is not ready for settlement.");
  }

  let needsNewTransaction = !transfer.settlementSignature || !transfer.settlementTransaction;
  if (transfer.settlementSignature && transfer.settlementTransaction) {
    const previousStatus = await getSignatureStatus(transfer.settlementSignature);
    if (
      previousStatus &&
      !previousStatus.err &&
      ["confirmed", "finalized"].includes(previousStatus.confirmationStatus || "")
    ) {
      await markEscrowSettled(transferId, transfer.settlementSignature);
      return;
    }
    if (previousStatus?.err) {
      needsNewTransaction = true;
    } else if (!previousStatus && transfer.settlementLastValidBlockHeight !== null) {
      const currentBlockHeight = await solanaRpcCall<number>("getBlockHeight", [
        { commitment: "confirmed" },
      ]);
      needsNewTransaction = BigInt(currentBlockHeight) > transfer.settlementLastValidBlockHeight;
    } else if (!previousStatus) {
      needsNewTransaction = true;
    }
  }

  if (needsNewTransaction) {
    const prepared = await prepareEscrowRelease({
      sender: address(transfer.senderWallet),
      escrowAddress: address(transfer.escrowAddress),
      giftId: Buffer.from(transfer.chainGiftId, "hex"),
      amountAtomic: transfer.amountAtomic,
      mintAddress: transfer.mintAddress ? address(transfer.mintAddress) : null,
    });
    const saved = await prisma.transfer.updateMany({
      where: {
        id: transferId,
        status: "CLAIMING",
        settlementSignature: transfer.settlementSignature,
      },
      data: {
        settlementSignature: prepared.signature,
        settlementTransaction: prepared.transactionBase64,
        settlementLastValidBlockHeight: BigInt(prepared.lastValidBlockHeight),
      },
    });
    transfer = await prisma.transfer.findUniqueOrThrow({ where: { id: transferId } });
    if (saved.count !== 1 && (!transfer.settlementSignature || !transfer.settlementTransaction)) {
      throw new HttpError(
        409,
        "settlement_conflict",
        "Another claim attempt is already settling this gift.",
      );
    }
  }

  if (!transfer.settlementSignature || !transfer.settlementTransaction) {
    throw new HttpError(
      409,
      "settlement_unavailable",
      "The escrow settlement transaction is not available yet.",
    );
  }
  await submitEscrowRelease(transfer.settlementTransaction, transfer.settlementSignature);
  const confirmedStatus = await getSignatureStatus(transfer.settlementSignature);
  if (
    !confirmedStatus ||
    confirmedStatus.err ||
    !["confirmed", "finalized"].includes(confirmedStatus.confirmationStatus || "")
  ) {
    throw new HttpError(
      502,
      "settlement_pending",
      "The escrow release has not been confirmed yet. Check again shortly.",
    );
  }
  await markEscrowSettled(transferId, transfer.settlementSignature);
}

function mapPaystackStatus(status: string): "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED" {
  const normalized = status.toLowerCase();
  if (normalized === "success" || normalized === "completed") return "COMPLETED";
  if (normalized === "failed" || normalized === "reversed") return "FAILED";
  if (normalized === "pending") return "PENDING";
  return "PROCESSING";
}

async function applyPaystackTransferStatus(input: {
  payoutId: string;
  status: string;
  eventTime: Date;
  eventId?: string;
  reference?: string;
}): Promise<void> {
  await prisma.$transaction(async (transaction) => {
    if (input.eventId && input.reference) {
      await transaction.providerWebhookEvent.create({
        data: {
          provider: "paystack",
          eventId: input.eventId,
          reference: input.reference,
          eventTime: input.eventTime,
        },
      });
    }
    const payout = await transaction.payout.findUnique({ where: { id: input.payoutId } });
    if (!payout) return;
    if (payout.providerEventAt && payout.providerEventAt.getTime() >= input.eventTime.getTime())
      return;

    const payoutStatus = mapPaystackStatus(input.status);
    await transaction.payout.update({
      where: { id: payout.id },
      data: {
        status: payoutStatus,
        providerEventAt: input.eventTime,
        submissionLeaseUntil: null,
        failureCode: payoutStatus === "FAILED" ? `paystack_${input.status.toLowerCase()}` : null,
      },
    });

    const transfer = await transaction.transfer.findUnique({ where: { id: payout.transferId } });
    if (!transfer) return;
    const transferStatus =
      payoutStatus === "COMPLETED"
        ? "COMPLETED"
        : payoutStatus === "FAILED"
          ? "PAYOUT_FAILED"
          : "PAYOUT_INITIATED";
    if (transfer.status !== transferStatus) {
      await transaction.transfer.update({
        where: { id: transfer.id },
        data: { status: transferStatus },
      });
      await transaction.transferStatusEvent.create({
        data: {
          transferId: transfer.id,
          fromStatus: transfer.status,
          toStatus: transferStatus,
          reason: `Paystack transfer status changed to ${input.status}.`,
        },
      });
    }
    if (payoutStatus === "COMPLETED") {
      void sendPushToAll({
        title: "Payment completed",
        body: "A payout has been completed for a gift you sent.",
        url: "/connect",
      });
    }
  });
}

async function markPaystackPayoutFailed(payoutId: string, code: string): Promise<void> {
  const now = new Date();
  await prisma.$transaction(async (transaction) => {
    const payout = await transaction.payout.findUnique({ where: { id: payoutId } });
    if (!payout || payout.status === "COMPLETED") return;
    await transaction.payout.update({
      where: { id: payoutId },
      data: {
        status: "FAILED",
        failureCode: code,
        providerEventAt: now,
        submissionLeaseUntil: null,
      },
    });
    const transfer = await transaction.transfer.findUnique({ where: { id: payout.transferId } });
    if (!transfer || transfer.status === "PAYOUT_FAILED") return;
    await transaction.transfer.update({
      where: { id: transfer.id },
      data: { status: "PAYOUT_FAILED" },
    });
    await transaction.transferStatusEvent.create({
      data: {
        transferId: transfer.id,
        fromStatus: transfer.status,
        toStatus: "PAYOUT_FAILED",
        reason: "Paystack declined the transfer request.",
      },
    });
  });
}

async function createOrReusePayout(transferId: string, amountPesewas: number) {
  try {
    return await createOrReusePayoutOnce(transferId, amountPesewas);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const latest = await prisma.payout.findFirst({
        where: { transferId },
        orderBy: { createdAt: "desc" },
      });
      if (latest) return latest;
    }
    throw error;
  }
}

async function createOrReusePayoutOnce(transferId: string, amountPesewas: number) {
  return prisma.$transaction(async (transaction) => {
    const transfer = await transaction.transfer.findUnique({ where: { id: transferId } });
    if (
      !transfer ||
      !["ESCROW_SETTLED", "PAYOUT_INITIATED", "PAYOUT_FAILED"].includes(transfer.status)
    ) {
      throw new HttpError(409, "escrow_not_settled", "The Solana escrow has not been settled.");
    }
    const provider = resolvePayoutProvider();
    const latest = await transaction.payout.findFirst({
      where: { transferId },
      orderBy: { createdAt: "desc" },
    });
    if (latest && latest.status !== "FAILED") {
      return latest;
    }

    const attemptCount = await transaction.payout.count({
      where: { transferId },
    });
    const reference = `gifto-${transferId.replace(/-/g, "")}-${attemptCount + 1}`;
    if (transfer.status !== "PAYOUT_INITIATED") {
      await transaction.transfer.update({
        where: { id: transfer.id },
        data: { status: "PAYOUT_INITIATED" },
      });
      await transaction.transferStatusEvent.create({
        data: {
          transferId,
          fromStatus: transfer.status,
          toStatus: "PAYOUT_INITIATED",
          reason: "Solana escrow is settled; payout is being prepared.",
        },
      });
    }
    return transaction.payout.create({
      data: {
        transferId,
        provider,
        status: "PENDING",
        amountGhs: new Prisma.Decimal(amountPesewas).div(100),
        currency: "GHS",
        idempotencyKey: reference,
      },
    });
  });
}

async function applyFonbnkOrderStatus(input: {
  payoutId: string;
  status: string;
  eventTime: Date;
  eventId?: string;
  reference?: string;
}): Promise<void> {
  await prisma.$transaction(async (transaction) => {
    if (input.eventId && input.reference) {
      await transaction.providerWebhookEvent.create({
        data: {
          provider: "fonbnk",
          eventId: input.eventId,
          reference: input.reference,
          eventTime: input.eventTime,
        },
      });
    }
    const payout = await transaction.payout.findUnique({ where: { id: input.payoutId } });
    if (!payout) return;
    if (payout.providerEventAt && payout.providerEventAt.getTime() >= input.eventTime.getTime())
      return;

    const payoutStatus = mapFonbnkStatus(input.status);
    await transaction.payout.update({
      where: { id: payout.id },
      data: {
        status: payoutStatus,
        providerEventAt: input.eventTime,
        submissionLeaseUntil: null,
        failureCode: payoutStatus === "FAILED" ? `fonbnk_${input.status.toLowerCase()}` : null,
      },
    });

    const transfer = await transaction.transfer.findUnique({ where: { id: payout.transferId } });
    if (!transfer) return;
    const transferStatus =
      payoutStatus === "COMPLETED"
        ? "COMPLETED"
        : payoutStatus === "FAILED"
          ? "PAYOUT_FAILED"
          : "PAYOUT_INITIATED";
    if (transfer.status !== transferStatus) {
      await transaction.transfer.update({
        where: { id: transfer.id },
        data: { status: transferStatus },
      });
      await transaction.transferStatusEvent.create({
        data: {
          transferId: transfer.id,
          fromStatus: transfer.status,
          toStatus: transferStatus,
          reason: `Fonbnk order status changed to ${input.status}.`,
        },
      });
    }
  });
}

async function markFonbnkPayoutFailed(payoutId: string, code: string): Promise<void> {
  const now = new Date();
  await prisma.$transaction(async (transaction) => {
    const payout = await transaction.payout.findUnique({ where: { id: payoutId } });
    if (!payout || payout.status === "COMPLETED") return;
    await transaction.payout.update({
      where: { id: payoutId },
      data: {
        status: "FAILED",
        failureCode: code,
        providerEventAt: now,
        submissionLeaseUntil: null,
      },
    });
    const transfer = await transaction.transfer.findUnique({ where: { id: payout.transferId } });
    if (!transfer || transfer.status === "PAYOUT_FAILED") return;
    await transaction.transfer.update({
      where: { id: transfer.id },
      data: { status: "PAYOUT_FAILED" },
    });
    await transaction.transferStatusEvent.create({
      data: {
        transferId: transfer.id,
        fromStatus: transfer.status,
        toStatus: "PAYOUT_FAILED",
        reason: "Fonbnk declined the transfer request.",
      },
    });
  });
}

async function initiatePayout(
  payoutId: string,
  input: { network: string; phone: string; name: string; userIp?: string },
  transferId: string,
) {
  const now = new Date();
  const transfer = await prisma.transfer.findUnique({ where: { id: transferId } });
  if (!transfer) throw new HttpError(404, "transfer_not_found", "Transfer not found.");

  const lease = await prisma.payout.updateMany({
    where: {
      id: payoutId,
      status: { in: ["QUEUED", "PENDING", "PROCESSING"] },
      OR: [{ submissionLeaseUntil: null }, { submissionLeaseUntil: { lte: now } }],
    },
    data: { submissionLeaseUntil: new Date(now.getTime() + 30_000) },
  });
  if (lease.count !== 1) {
    return prisma.payout.findUniqueOrThrow({ where: { id: payoutId } });
  }

  let payout = await prisma.payout.findUniqueOrThrow({ where: { id: payoutId } });
  let activeProvider =
    payout.provider === "fonbnk" || payout.provider === "paystack"
      ? payout.provider
      : resolvePayoutProvider();

  // --- Jupiter SOL → USDC normalization (before Fonbnk quote) ---
  if (transfer.asset === "SOL" && transfer.amountAtomic > 0n) {
    const senderPublicKey = transfer.senderWallet || "";
    try {
      const swapInfo = await swapSolToUsdc(transfer.amountAtomic, senderPublicKey);
      console.info(
        `Jupiter SOL→USDC swap for transfer ${transferId}: simulated=${swapInfo.simulated}, input SOL=${transfer.amountAtomic.toString()}, output USDC=${swapInfo.usdcAmountAtomic.toString()}`,
      );
      await prisma.transferStatusEvent.create({
        data: {
          transferId,
          fromStatus: transfer.status,
          toStatus: transfer.status,
          reason: swapInfo.simulated
            ? `Jupiter Devnet pass-through normalized ${transfer.amountAtomic.toString()} lamports to ${swapInfo.usdcAmountAtomic.toString()} USDC micro-units.`
            : `Jupiter swap normalized ${transfer.amountAtomic.toString()} lamports to ${swapInfo.usdcAmountAtomic.toString()} USDC micro-units.`,
        },
      });
    } catch (swapError) {
      console.error(`Jupiter SOL→USDC swap failed for transfer ${transferId}:`, swapError);
    }
  }

  try {
    if (activeProvider === "fonbnk") {
      try {
        const carrierCode = mapNetworkToFonbnkCarrier(input.network);
        const phone233 = input.phone.startsWith("233")
          ? input.phone
          : `233${input.phone.replace(/^0/, "")}`;
        const orderParams = payout.idempotencyKey;

        if (payout.providerReference) {
          const existing = await getFonbnkOrder(orderParams);
          await applyFonbnkOrderStatus({
            payoutId,
            status: existing.status,
            eventTime: new Date(
              existing.updatedAt ?? existing.createdAt ?? new Date().toISOString(),
            ),
            reference: orderParams,
          });
          return prisma.payout.findUniqueOrThrow({ where: { id: payoutId } });
        }

        const quoteValidation = validateGhanaMomoQuote(Number(payout.amountGhs));
        if (!quoteValidation.valid) {
          throw new HttpError(
            400,
            "invalid_quote_amount",
            `Invalid Ghana Mobile Money amount: ${quoteValidation.message}`,
          );
        }
        const fonbnkSandbox = isFonbnkSandbox();
        const payoutAmountGhs = quoteValidation.amountGhs;
        const quote = await getFonbnkQuote({
          payoutAmountGhs,
          carrierCode,
        });
        console.info(
          `Fonbnk quote result quoteId=${quote.quoteId} depositAmount=${quote.deposit?.cashout?.amountBeforeFees} payoutAmount=${quote.payout?.cashout?.amountAfterFees} rate=${quote.payout?.cashout?.exchangeRate} expiresAt=${quote.quoteExpiresAt}`,
        );

        const senderWalletAddress =
          process.env.FONBNK_SENDER_WALLET_ADDRESS?.trim() || transfer.senderWallet || undefined;
        const userEmail = process.env.FONBNK_USER_EMAIL?.trim() || `gifto+${phone233}@example.com`;
        const userIp = input.userIp?.trim() || process.env.FONBNK_USER_IP?.trim() || "203.0.113.1";

        const order = await createFonbnkOrder({
          quoteId: quote.quoteId,
          orderParams,
          userEmail,
          userCountryIsoCode: "GH",
          userIp,
          phoneNumber: phone233,
          carrierCode,
          payoutAmountGhs,
          senderWalletAddress,
          sandboxForcedFlows: fonbnkSandbox,
        });

        await prisma.payout.update({
          where: { id: payoutId },
          data: { providerReference: order.id },
        });
        console.info(
          `Fonbnk order created orderId=${order.id} orderParams=${order.orderParams} status=${order.status} deposit=${order.depositAmount} ${order.depositCurrencyCode || "SOLANA_USDC"} payout=${order.payoutAmount} ${order.payoutCurrencyCode || "GHS"} recipient=${order.depositInstructions?.recipientWalletAddress || "n/a"}`,
        );
        await prisma.transferStatusEvent.create({
          data: {
            transferId,
            fromStatus: transfer.status,
            toStatus: transfer.status,
            reason: `Fonbnk order ${order.id} created (status ${order.status}): awaiting ${order.depositAmount ?? "?"} ${order.depositCurrencyCode || "SOLANA_USDC"} deposit to pay out ${order.payoutAmount ?? payoutAmountGhs} ${order.payoutCurrencyCode || "GHS"}. Deposit address: ${order.depositInstructions?.recipientWalletAddress || "see Fonbnk order"}.`,
          },
        });

        let currentOrder = order;
        if (fonbnkSandbox && currentOrder.status === "deposit_awaiting" && currentOrder.id) {
          try {
            const sandboxHash =
              process.env.FONBNK_SANDBOX_TRANSACTION_HASH?.trim() ||
              generateSandboxTransactionHash(`${currentOrder.id}:${orderParams}`);
            await confirmFonbnkOrder(currentOrder.id, sandboxHash);
          } catch (confirmError) {
            console.warn(
              `Fonbnk sandbox confirm failed for transfer ${transferId}:`,
              confirmError instanceof Error ? confirmError.message : confirmError,
            );
          }
          try {
            currentOrder = await getFonbnkOrder(orderParams);
          } catch {
            // Keep the create-order snapshot if the refetch fails.
          }
        }

        await applyFonbnkOrderStatus({
          payoutId,
          status: currentOrder.status,
          eventTime: new Date(
            currentOrder.updatedAt ?? currentOrder.createdAt ?? new Date().toISOString(),
          ),
          reference: orderParams,
        });
        console.info(`Fonbnk primary payout fulfilled for transfer ${transferId}.`);
        return prisma.payout.findUniqueOrThrow({ where: { id: payoutId } });
      } catch (error) {
        const recoverable = isRecoverableFonbnkError(error);
        const fallbackEnabled = process.env.FONBNK_FALLBACK_TO_PAYSTACK?.toLowerCase() !== "false";
        if (!recoverable || !fallbackEnabled) throw error;
        console.warn(
          `Fonbnk unavailable for transfer ${transferId}, falling back to Paystack. ` +
            `error=${error instanceof Error ? error.name : "UnknownError"} ` +
            `status=${error instanceof FonbnkError ? error.status : "n/a"} ` +
            `code=${error instanceof FonbnkError ? (error.code ?? "n/a") : "n/a"} ` +
            `message=${error instanceof Error ? error.message : String(error)} ` +
            `senderWalletAddress=${process.env.FONBNK_SENDER_WALLET_ADDRESS?.trim() || transfer.senderWallet || "none"}`,
        );
        activeProvider = "paystack";
        await prisma.payout.update({
          where: { id: payoutId },
          data: { provider: "paystack", providerReference: null },
        });
        payout = await prisma.payout.findUniqueOrThrow({ where: { id: payoutId } });
      }
    }

    assertPaystackConfigured();

    if (payout.providerReference) {
      const verified = await verifyTransfer(payout.idempotencyKey);
      await applyPaystackTransferStatus({
        payoutId,
        status: verified.status,
        eventTime: statusTime(verified),
      });
      return prisma.payout.findUniqueOrThrow({ where: { id: payoutId } });
    }

    try {
      const recovered = await verifyTransfer(payout.idempotencyKey);
      await prisma.payout.update({
        where: { id: payoutId },
        data: { providerReference: recovered.transfer_code },
      });
      await applyPaystackTransferStatus({
        payoutId,
        status: recovered.status,
        eventTime: statusTime(recovered),
      });
      return prisma.payout.findUniqueOrThrow({ where: { id: payoutId } });
    } catch (error) {
      if (error instanceof PaystackError && error.status === 404) {
        // Fall through to initiate.
      } else {
        throw error;
      }
    }

    if (!payout.recipientCode) {
      const recipient = await createTransferRecipient({
        name: input.name,
        accountNumber: input.phone,
        network: input.network,
      });
      await prisma.payout.update({
        where: { id: payoutId },
        data: { recipientCode: recipient.recipient_code },
      });
      payout = await prisma.payout.findUniqueOrThrow({ where: { id: payoutId } });
    }

    const amountPesewas = Math.round(Number(payout.amountGhs) * 100);
    const initiated = await initiateTransfer({
      amountPesewas,
      recipientCode: payout.recipientCode!,
      reference: payout.idempotencyKey,
      reason: `Gifto transfer ${transferId}`,
    });
    await prisma.payout.update({
      where: { id: payoutId },
      data: { providerReference: initiated.transfer_code },
    });
    await applyPaystackTransferStatus({
      payoutId,
      status: initiated.status,
      eventTime: statusTime(initiated),
    });
    console.info(`Paystack payout fulfilled for transfer ${transferId}.`);
  } catch (error) {
    const isDevnetOrSandbox =
      process.env.SOLANA_CLUSTER === "devnet" ||
      process.env.SOLANA_NETWORK === "devnet" ||
      process.env.PAYOUT_SIMULATE_ON_SANDBOX_FALLBACK === "true";
    if (error instanceof FonbnkError) {
      await markFonbnkPayoutFailed(payoutId, error.code || `fonbnk_http_${error.status}`);
      if (isDevnetOrSandbox) {
        console.warn(
          `Devnet/sandbox fallback: marking payout ${payoutId} sandbox_simulated completed locally. ` +
            `No Fonbnk order was created and no MoMo payment was sent. Fonbnk error code=${error.code ?? "n/a"} message=${error.message}`,
        );
        const simulatedRef = `sandbox_simulated_${payout.idempotencyKey}`;
        await applyFonbnkOrderStatus({
          payoutId,
          status: "completed",
          eventTime: new Date(),
          reference: payout.idempotencyKey,
        });
        await prisma.payout.update({
          where: { id: payoutId },
          data: { provider: "sandbox_simulated", providerReference: simulatedRef },
        });
        return prisma.payout.findUniqueOrThrow({ where: { id: payoutId } });
      }
      throw new HttpError(
        502,
        "payout_rejected",
        error.message || "Off-ramp declined the payout. Check the recipient details and try again.",
      );
    }
    if (error instanceof PaystackError) {
      console.error(
        `Paystack fallback failed status=${error.status} message=${error.message} transferId=${transferId}`,
      );
      await markPaystackPayoutFailed(payoutId, `paystack_http_${error.status}`);
      if (isDevnetOrSandbox) {
        console.warn(
          `Devnet/sandbox fallback: marking payout ${payoutId} sandbox_simulated completed locally. ` +
            `No Paystack/Fonbnk payout was created and no MoMo payment was sent. Paystack error status=${error.status} message=${error.message}`,
        );
        const simulatedRef = `sandbox_simulated_${payout.idempotencyKey}`;
        await applyPaystackTransferStatus({
          payoutId,
          status: "COMPLETED",
          eventTime: new Date(),
          reference: payout.idempotencyKey,
        });
        await prisma.payout.update({
          where: { id: payoutId },
          data: { provider: "sandbox_simulated", providerReference: simulatedRef },
        });
        return prisma.payout.findUniqueOrThrow({ where: { id: payoutId } });
      }
      if (error.status >= 400 && error.status < 500) {
        throw new HttpError(
          502,
          "payout_rejected",
          error.message ||
            "Off-ramp declined the payout. Check the recipient details and try again.",
        );
      }
    }
    await prisma.payout.updateMany({
      where: { id: payoutId },
      data: { submissionLeaseUntil: null },
    });
    if (activeProvider === "paystack" && error instanceof PaystackError) {
      return prisma.payout.findUniqueOrThrow({ where: { id: payoutId } });
    }
    throw error;
  } finally {
    await prisma.payout.updateMany({
      where: { id: payoutId, submissionLeaseUntil: { not: null } },
      data: { submissionLeaseUntil: null },
    });
  }
  return prisma.payout.findUniqueOrThrow({ where: { id: payoutId } });
}

const claimPayoutInput = z.object({
  network: z.enum(["mtn", "telecel", "at"]),
  phone: z.string().min(9).max(16),
  name: z.string().trim().min(1).max(120).optional(),
});

app.post("/api/claims/:slug/payout", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    await assertEscrowSettlementConfigured();
    const input = claimPayoutInput.safeParse(req.body);
    if (!input.success)
      throw new HttpError(
        400,
        "invalid_payout",
        "Check the Ghana mobile money number and network.",
      );
    try {
      normalizeGhanaPhoneNumber(input.data.phone);
      getPaystackBankCode(input.data.network);
    } catch (error) {
      throw new HttpError(
        400,
        "invalid_payout",
        error instanceof Error ? error.message : "Invalid mobile money details.",
      );
    }

    let claim = await findClaim(req.params.slug);
    if (!claim) throw new HttpError(404, "invalid", "Gift not found.");
    await requirePinClaimSession(
      req,
      req.params.slug,
      claim.transfer.id,
      Boolean(claim.transfer.pinVerification),
    );
    let transfer = claim.transfer;
    if (transfer.status === "LOCKED") {
      if (transfer.expiresAt.getTime() <= Date.now())
        throw new HttpError(410, "expired", "This gift has expired.");
      const now = new Date();
      const locked = await prisma.$transaction(async (transaction) => {
        const updated = await transaction.transfer.updateMany({
          where: { id: transfer.id, status: "LOCKED", expiresAt: { gt: now } },
          data: { status: "CLAIMING" },
        });
        if (updated.count !== 1) return false;
        await transaction.claimToken.update({
          where: { id: claim!.id },
          data: { redeemedAt: now },
        });
        await transaction.transferStatusEvent.create({
          data: {
            transferId: transfer.id,
            fromStatus: "LOCKED",
            toStatus: "CLAIMING",
            reason: "Recipient claim was validated and atomically locked.",
          },
        });
        return true;
      });
      if (!locked) {
        claim = await findClaim(req.params.slug);
        if (!claim) throw new HttpError(404, "invalid", "Gift not found.");
        transfer = claim.transfer;
      } else {
        transfer = await prisma.transfer.findUniqueOrThrow({
          where: { id: transfer.id },
          include: { pinVerification: true },
        });
        void sendPushToAll({
          title: "Gift claimed",
          body: "A gift you sent was just claimed.",
          url: "/connect",
        });
      }
    }

    if (["PAYOUT_INITIATED", "COMPLETED"].includes(transfer.status)) {
      const existing = await prisma.payout.findFirst({
        where: { transferId: transfer.id },
        orderBy: { createdAt: "desc" },
      });
      if (existing) {
        res.json(getPayoutState(existing));
        return;
      }
    }
    if (transfer.status === "CLAIMING") await settleEscrow(transfer.id);
    transfer = await prisma.transfer.findUniqueOrThrow({
      where: { id: transfer.id },
      include: { pinVerification: true },
    });
    if (!["ESCROW_SETTLED", "PAYOUT_FAILED", "PAYOUT_INITIATED"].includes(transfer.status)) {
      throw new HttpError(
        409,
        "claim_state_changed",
        "This gift cannot be paid out in its current state.",
      );
    }
    const amountGhs = Math.round(calcFee(Number(transfer.amountGhs)).net);
    const amountPesewas = Math.round(amountGhs * 100);
    if (!Number.isSafeInteger(amountPesewas) || amountPesewas <= 0) {
      throw new HttpError(400, "invalid_amount", "This gift has no payable GHS amount.");
    }
    const payout = await createOrReusePayout(transfer.id, amountPesewas);
    const result = await initiatePayout(
      payout.id,
      {
        network: input.data.network,
        phone: normalizeGhanaPhoneNumber(input.data.phone),
        name: input.data.name || transfer.recipientName,
        userIp: req.ip,
      },
      transfer.id,
    );
    const fonbnkOrder = await fetchFonbnkOrderSummary(result);
    res.json(fonbnkOrder ? { ...getPayoutState(result), fonbnkOrder } : getPayoutState(result));
  } catch (error) {
    next(error);
  }
});

app.get("/api/claims/:slug/payout", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const claim = await findClaim(req.params.slug);
    if (!claim) throw new HttpError(404, "invalid", "Gift not found.");
    const payout = await prisma.payout.findFirst({
      where: { transferId: claim.transfer.id },
      orderBy: { createdAt: "desc" },
    });
    if (!payout) {
      const state =
        claim.transfer.status === "CLAIMING"
          ? { state: "securing" as const }
          : claim.transfer.status === "ESCROW_SETTLED"
            ? { state: "preparing" as const }
            : claim.transfer.status === "PAYOUT_FAILED"
              ? { state: "failed" as const }
              : { state: "idle" as const };
      res.json(state);
      return;
    }
    let fonbnkSummary: ReturnType<typeof summarizeFonbnkOrder> | undefined;
    if (
      payout.status === "QUEUED" ||
      payout.status === "PENDING" ||
      payout.status === "PROCESSING"
    ) {
      try {
        if (payout.provider === "fonbnk") {
          let order = await getFonbnkOrder(payout.idempotencyKey);
          if (isFonbnkSandbox() && order.status === "deposit_awaiting" && order.id) {
            try {
              const sandboxHash =
                process.env.FONBNK_SANDBOX_TRANSACTION_HASH?.trim() ||
                generateSandboxTransactionHash(`${order.id}:${payout.idempotencyKey}`);
              await confirmFonbnkOrder(order.id, sandboxHash);
            } catch (confirmError) {
              console.warn(
                `Fonbnk sandbox confirm on poll failed for payout ${payout.id}:`,
                confirmError instanceof Error ? confirmError.message : confirmError,
              );
            }
            try {
              order = await getFonbnkOrder(payout.idempotencyKey);
            } catch {
              // Keep the previous snapshot if the refetch fails.
            }
          }
          await applyFonbnkOrderStatus({
            payoutId: payout.id,
            status: order.status,
            eventTime: new Date(order.updatedAt ?? order.createdAt ?? new Date().toISOString()),
            reference: payout.idempotencyKey,
          });
          fonbnkSummary = summarizeFonbnkOrder(order);
        } else {
          const verified = await verifyTransfer(payout.idempotencyKey);
          await applyPaystackTransferStatus({
            payoutId: payout.id,
            status: verified.status,
            eventTime: statusTime(verified),
          });
        }
      } catch (error) {
        const isNotFound =
          (error instanceof PaystackError && error.status === 404) ||
          (error instanceof FonbnkError && error.status === 404);
        const isTransient =
          (error instanceof FonbnkError &&
            (error.status === 0 || error.status === 429 || error.status >= 500)) ||
          (error instanceof PaystackError && (error.status === 429 || error.status >= 500));
        if (!isNotFound && !isTransient) throw error;
      }
    }
    const freshPayout = await prisma.payout.findUniqueOrThrow({ where: { id: payout.id } });
    fonbnkSummary ??=
      freshPayout.provider === "fonbnk" ? await fetchFonbnkOrderSummary(freshPayout) : undefined;
    res.json(
      fonbnkSummary
        ? { ...getPayoutState(freshPayout), fonbnkOrder: fonbnkSummary }
        : getPayoutState(freshPayout),
    );
  } catch (error) {
    next(error);
  }
});

app.post("/api/claims/:slug/feedback", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const input = giftFeedbackInput.safeParse(req.body);
    if (!input.success) {
      throw new HttpError(
        400,
        "invalid_feedback",
        "Enter a thank-you message, reaction, or rating.",
      );
    }
    const claim = await findClaim(req.params.slug);
    if (!claim) throw new HttpError(404, "invalid", "Gift not found.");
    if (claim.transfer.status !== "COMPLETED") {
      throw new HttpError(
        409,
        "feedback_not_available",
        "Feedback is available after the payout is confirmed.",
      );
    }
    const completedPayout = await prisma.payout.findFirst({
      where: { transferId: claim.transfer.id, status: "COMPLETED" },
      select: { id: true },
    });
    if (!completedPayout) {
      throw new HttpError(
        409,
        "feedback_not_available",
        "Feedback is available after the payout is confirmed.",
      );
    }

    await prisma.giftFeedback.upsert({
      where: { transferId: claim.transfer.id },
      create: {
        transferId: claim.transfer.id,
        message: input.data.message || null,
        reaction: input.data.reaction || null,
        rating: input.data.rating ?? null,
      },
      update: {
        ...(input.data.message !== undefined ? { message: input.data.message || null } : {}),
        ...(input.data.reaction !== undefined ? { reaction: input.data.reaction } : {}),
        ...(input.data.rating !== undefined ? { rating: input.data.rating } : {}),
      },
    });
    res.json({ saved: true });
  } catch (error) {
    next(error);
  }
});

const paystackWebhookSchema = z.object({
  event: z.enum(["transfer.success", "transfer.failed", "transfer.reversed"]),
  data: z
    .object({
      reference: z.string().min(16).max(50),
    })
    .passthrough(),
});

const fonbnkWebhookSchema = z.object({
  event: z.string().min(1),
  data: z
    .object({
      order: z
        .object({
          _id: z.string().min(1),
          merchantOrderParams: z.string().min(1),
          status: z.string().min(1),
        })
        .passthrough(),
    })
    .passthrough(),
});

app.post("/api/paystack/webhook", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const rawBody = (req as RequestWithRawBody).rawBody;
    const signature = req.header("x-paystack-signature") || "";
    if (!rawBody || !verifyPaystackSignature(rawBody, signature, getPaystackWebhookSecret())) {
      return res
        .status(401)
        .json({ error: { code: "invalid_signature", message: "Webhook signature is invalid." } });
    }
    const event = paystackWebhookSchema.safeParse(req.body);
    if (!event.success) return res.status(200).json({ received: true, ignored: true });
    const payout = await prisma.payout.findUnique({
      where: { idempotencyKey: event.data.data.reference },
    });
    if (!payout || payout.provider !== "paystack")
      return res.status(200).json({ received: true, ignored: true });
    const verified = await verifyTransfer(event.data.data.reference);
    const eventId = createHash("sha256").update(rawBody).digest("hex");
    try {
      await applyPaystackTransferStatus({
        payoutId: payout.id,
        status: verified.status,
        eventTime: statusTime(verified),
        eventId,
        reference: event.data.data.reference,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return res.status(200).json({ received: true, duplicate: true });
      }
      throw error;
    }
    res.status(200).json({ received: true });
  } catch (error) {
    next(error);
  }
});

app.post("/api/fonbnk/webhook", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const rawBody = (req as RequestWithRawBody).rawBody;
    const signature = req.header("x-signature") || req.header("x-fonbnk-signature") || "";
    const timestamp = req.header("x-timestamp") || "";
    if (!rawBody || !verifyFonbnkWebhookSignature(rawBody, signature, getFonbnkWebhookSecret())) {
      return res.status(401).json({
        error: { code: "invalid_signature", message: "Fonbnk webhook signature is invalid." },
      });
    }
    if (timestamp) {
      const tsMs = Number(timestamp);
      if (!Number.isFinite(tsMs) || Math.abs(Date.now() - tsMs) > 5 * 60_000) {
        return res.status(400).json({
          error: {
            code: "stale_timestamp",
            message: "Fonbnk webhook timestamp is invalid or expired.",
          },
        });
      }
    }
    const event = fonbnkWebhookSchema.safeParse(req.body);
    if (!event.success) return res.status(200).json({ received: true, ignored: true });
    const orderParams = event.data.data.order.merchantOrderParams;
    const payout = await prisma.payout.findUnique({ where: { idempotencyKey: orderParams } });
    if (!payout || payout.provider !== "fonbnk")
      return res.status(200).json({ received: true, ignored: true });
    const now = new Date();
    const eventId = createHash("sha256").update(rawBody).digest("hex");
    try {
      await applyFonbnkOrderStatus({
        payoutId: payout.id,
        status: event.data.data.order.status,
        eventTime: now,
        reference: orderParams,
        eventId,
      });
    } catch (applyError) {
      if (
        applyError instanceof Prisma.PrismaClientKnownRequestError &&
        applyError.code === "P2002"
      ) {
        return res.status(200).json({ received: true, duplicate: true });
      }
      if (
        applyError instanceof FonbnkError &&
        /recoverable|route|unavailable/i.test(applyError.message)
      ) {
        return res.status(200).json({ received: true, deferred: true, reason: applyError.message });
      }
      throw applyError;
    }
    res.status(200).json({ received: true });
  } catch (error) {
    next(error);
  }
});

const rpcMethods = new Set([
  "getAccountInfo",
  "getBalance",
  "getBlockHeight",
  "getEpochInfo",
  "getFeeForMessage",
  "getLatestBlockhash",
  "getMinimumBalanceForRentExemption",
  "getSignatureStatuses",
  "getTokenAccountsByOwner",
  "getVersion",
  "sendTransaction",
  "simulateTransaction",
]);
function validateRpcBody(
  body: unknown,
): body is { jsonrpc: string; id: number | string; method: string; params?: unknown[] } {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return false;
  const value = body as Record<string, unknown>;
  return (
    value.jsonrpc === "2.0" &&
    (typeof value.id === "number" || typeof value.id === "string") &&
    typeof value.method === "string" &&
    rpcMethods.has(value.method) &&
    (value.params === undefined || Array.isArray(value.params))
  );
}

app.post("/api/solana-rpc", (req, res, next) => {
  if (!validateRpcBody(req.body)) {
    res.status(400).json({
      error: {
        code: "rpc_method_not_allowed",
        message: "This Solana RPC request is not available.",
      },
    });
    return;
  }
  next();
});

app.post("/api/solana-rpc", async (req, res, next) => {
  try {
    const upstream = await fetch(getSolanaRpcUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req.body),
      signal: AbortSignal.timeout(20_000),
    });
    res
      .status(upstream.status)
      .type("application/json")
      .send(await upstream.text());
  } catch (error) {
    next(error);
  }
});

// ---- PWA: Web Push + Dynamic OG ----

app.get("/api/push/status", async (_req, res, next) => {
  try {
    if (!isVapidConfigured()) {
      res.json({ configured: false, publicKey: null, subject: null });
      return;
    }
    res.json({
      configured: true,
      publicKey: process.env.VAPID_PUBLIC_KEY,
      subject: process.env.VAPID_SUBJECT || "mailto:hello@sendgifto.vercel.app",
    });
  } catch (error) {
    next(error);
  }
});

const pushSubscriptionSchema = z.object({
  endpoint: z.string().min(1),
  keys: z
    .object({
      p256dh: z.string().optional(),
      auth: z.string().optional(),
    })
    .default({}),
});

app.post("/api/push/subscribe", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const input = pushSubscriptionSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({
        error: { code: "invalid_subscription", message: "Invalid push subscription." },
      });
      return;
    }
    const { endpoint, keys } = input.data;
    await prisma.pushSubscription.upsert({
      where: { endpoint },
      update: { p256dh: keys.p256dh || null, auth: keys.auth || null },
      create: { endpoint, p256dh: keys.p256dh || null, auth: keys.auth || null },
    });
    res.status(201).json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.delete("/api/push/subscribe", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const input = pushSubscriptionSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({
        error: { code: "invalid_subscription", message: "Invalid push subscription." },
      });
      return;
    }
    await prisma.pushSubscription.deleteMany({ where: { endpoint: input.data.endpoint } });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

async function sendPushToAll(payload: {
  title: string;
  body: string;
  url?: string;
  icon?: string;
  tag?: string;
}) {
  if (!isVapidConfigured()) return;
  try {
    ensureVapidConfigured();
  } catch {
    return;
  }
  try {
    const subs = await prisma.pushSubscription.findMany();
    const body = JSON.stringify(payload);
    await Promise.allSettled(
      subs.map(async (sub) => {
        try {
          await sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.p256dh || "",
                auth: sub.auth || "",
              },
            },
            body,
          );
        } catch (e: unknown) {
          // 410 Gone = subscription expired; clean it up
          const err = e as { statusCode?: number };
          if (err.statusCode === 410) {
            try {
              await prisma.pushSubscription.delete({ where: { endpoint: sub.endpoint } });
            } catch {}
          }
        }
      }),
    );
  } catch {
    // DB not configured or other error — ignore push failures
  }
}

const waitlistSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").max(254),
  list: z.string().trim().min(1).max(40).default("waitlist"),
});

app.post("/api/subscribe", async (req, res, next) => {
  try {
    assertDatabaseConfigured();
    const parsed = waitlistSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: "invalid_email",
          message: "Enter a valid email address.",
        },
      });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    const existing = await prisma.waitlistEntry.findUnique({ where: { email } });
    if (existing) {
      res.status(409).json({
        error: {
          code: "already_subscribed",
          message: "You're already on the list.",
        },
      });
      return;
    }
    await prisma.waitlistEntry.create({
      data: { email, list: parsed.data.list },
    });
    res.status(201).json({ ok: true });
  } catch (error) {
    next(error);
  }
});

function escapeXml(value: string) {
  return value.replace(/[<>&"']/g, "").trim();
}

function escapeHtmlAttr(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function buildOgImageSVG(receiver: string, sender?: string) {
  const safeName = escapeXml(receiver).slice(0, 42) || "Friend";
  const safeSender = sender ? escapeXml(sender).slice(0, 32) : "";
  const subtitle = safeSender
    ? `From ${safeSender} · Claim straight to Mobile Money`
    : "Claim on Gifto — straight to Mobile Money, no wallet needed";
  return `<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
    <rect width="1200" height="630" fill="#0D0E0E"/>
    <rect x="44" y="44" width="1112" height="542" rx="36" fill="#141816" stroke="#243129" stroke-width="2"/>
    <circle cx="600" cy="205" r="84" fill="#C7F464"/>
    <g transform="translate(562,167) scale(2.4)" fill="none" stroke="#0D0E0E" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7">
      <rect x="7" y="12" width="18" height="13" rx="2"/>
      <path d="M16 12v13M7 16h18M16 12h-3.5a2.5 2.5 0 1 1 2.5-2.5V12Zm0 0h3.5a2.5 2.5 0 1 0-2.5-2.5V12Z"/>
    </g>
    <text x="600" y="348" font-family="Arial, sans-serif" font-size="24" font-weight="700" letter-spacing="4" fill="#C7F464" text-anchor="middle">PRIVATE GIFT</text>
    <text x="600" y="425" font-family="Arial, sans-serif" font-size="66" font-weight="700" fill="#F7F7F3" text-anchor="middle">A gift for ${safeName}</text>
    <text x="600" y="492" font-family="Arial, sans-serif" font-size="28" fill="#B6C2B9" text-anchor="middle">${subtitle}</text>
  </svg>`;
}

app.get("/api/og-image", async (req, res, next) => {
  try {
    const receiver =
      typeof req.query.receiver === "string" && req.query.receiver.trim().length > 0
        ? req.query.receiver.trim().slice(0, 60)
        : "Friend";
    const sender =
      typeof req.query.sender === "string" && req.query.sender.trim().length > 0
        ? req.query.sender.trim().slice(0, 40)
        : undefined;
    const svg = buildOgImageSVG(receiver, sender);
    const png = await sharp(Buffer.from(svg)).png().toBuffer();
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
    res.setHeader("Content-Length", String(png.length));
    res.send(png);
  } catch (error) {
    next(error);
  }
});

function loadHtmlTemplate(): string | null {
  const candidates = [
    path.resolve(process.cwd(), "dist", "index.html"),
    path.resolve(process.cwd(), "index.html"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return readFileSync(candidate, "utf8");
    }
  }
  return null;
}

function replaceMetaTag(html: string, attr: "property" | "name", key: string, value: string): string {
  const safeVal = escapeHtmlAttr(value);
  const re = new RegExp(
    `(<meta\\s+[^>]*${attr}="${key}"[^>]*\\bcontent=")[^"]*("[^>]*>)`,
    "i",
  );
  if (re.test(html)) {
    return html.replace(re, `$1${safeVal}$2`);
  }
  const reRev = new RegExp(
    `(<meta\\s+[^>]*\\bcontent=")[^"]*("[^>]*${attr}="${key}"[^>]*>)`,
    "i",
  );
  if (reRev.test(html)) {
    return html.replace(reRev, `$1${safeVal}$2`);
  }
  return html;
}

app.get(["/claim/:claimSlug", "/claim/:claimSlug/*splat", "/gift/:claimSlug", "/gift/:claimSlug/*splat"], async (req, res, next) => {
  try {
    const template = loadHtmlTemplate();
    if (!template) {
      next();
      return;
    }
    const rawSlug = typeof req.params.claimSlug === "string" ? req.params.claimSlug.trim() : "";
    let recipientName = "Friend";
    let senderName = "";
    let description = "Open this private Gifto link to claim straight to Mobile Money — no wallet required.";

    if (rawSlug && Boolean(process.env.DATABASE_URL?.trim())) {
      try {
        const tokenHash = hashClaimToken(rawSlug);
        const claimRecord = await prisma.claimToken.findUnique({
          where: { tokenHash },
          select: {
            transfer: {
              select: {
                recipientName: true,
                senderName: true,
                amountGhs: true,
                message: true,
              },
            },
          },
        });
        const transfer = claimRecord?.transfer;
        if (transfer) {
          recipientName = transfer.recipientName || "Friend";
          senderName = transfer.senderName || "";
          const notePreview = transfer.message?.trim() ? `“${transfer.message.trim().slice(0, 110)}” — ` : "";
          description = `${notePreview}Claim your GH¢${Number(transfer.amountGhs).toFixed(2)} gift straight to Mobile Money.`;
        }
      } catch {
        // Fallback cleanly to default recipient metadata
      }
    }

    const proto = (req.headers["x-forwarded-proto"] as string)?.split(",")[0]?.trim() || req.protocol || "https";
    const host = (req.headers["x-forwarded-host"] as string)?.split(",")[0]?.trim() || req.get("host") || "sendgifto.vercel.app";
    const origin = `${proto}://${host}`;
    const pageUrl = `${origin}${req.originalUrl}`;
    const ogImageUrl = `${origin}/api/og-image?receiver=${encodeURIComponent(recipientName)}${
      senderName ? `&sender=${encodeURIComponent(senderName)}` : ""
    }`;
    const title = `Gifto gift for ${recipientName}`;

    let html = template;
    html = replaceMetaTag(html, "property", "og:title", title);
    html = replaceMetaTag(html, "property", "og:description", description);
    html = replaceMetaTag(html, "property", "og:url", pageUrl);
    html = replaceMetaTag(html, "property", "og:image", ogImageUrl);
    html = replaceMetaTag(html, "property", "og:image:alt", `Gifto gift card for ${recipientName}`);
    html = replaceMetaTag(html, "name", "twitter:title", title);
    html = replaceMetaTag(html, "name", "twitter:description", description);
    html = replaceMetaTag(html, "name", "twitter:image", ogImageUrl);
    html = replaceMetaTag(html, "name", "twitter:image:alt", `Gifto gift card for ${recipientName}`);

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
    res.send(html);
  } catch (error) {
    next(error);
  }
});

const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  if (error instanceof HttpError) {
    res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.missing.length ? { missing: error.missing } : {}),
      },
    });
    return;
  }
  if (error instanceof PaystackConfigurationError) {
    res.status(503).json({
      error: {
        code: error.code,
        message: error.message,
        missing: error.missing,
      },
    });
    return;
  }
  if (error instanceof ConfigurationError) {
    res.status(503).json({
      error: {
        code: "configuration_required",
        message: "The live transfer service is not configured yet.",
        missing: error.missing,
      },
    });
    return;
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      res.status(409).json({
        error: { code: "conflict", message: "This request conflicts with an existing transfer." },
      });
      return;
    }
    if (error.code === "P2025") {
      res
        .status(404)
        .json({ error: { code: "not_found", message: "The requested gift was not found." } });
      return;
    }
  }
  console.error("Gifto API request failed:", error instanceof Error ? error.name : "unknown error");
  res
    .status(500)
    .json({ error: { code: "internal_error", message: "The request could not be completed." } });
};

app.use(errorHandler);

validateStartupEnvironment();

const isTestRunner = process.argv.some((arg) => arg.includes(".test."));
if (!process.env.VERCEL && !isTestRunner) {
  app.listen(apiPort, "0.0.0.0", () => {
    console.info(`Gifto API listening on port ${apiPort}`);
  });

  process.on("SIGINT", async () => {
    await prisma.$disconnect();
    process.exit(0);
  });

  process.on("SIGTERM", async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

export default app;
