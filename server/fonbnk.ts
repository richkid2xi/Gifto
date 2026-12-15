import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { FonbnkConfigurationError, getFonbnkConfig } from "./fonbnkConfig";
export { FonbnkConfigurationError };

export class FonbnkError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "FonbnkError";
  }
}

// Recoverable provider/config/route errors: routing should fall back to Paystack.
export class FonbnkUnavailableError extends FonbnkError {
  constructor(message: string, code?: string) {
    super(message, 0, code);
    this.name = "FonbnkUnavailableError";
  }
}

export class FonbnkRouteError extends FonbnkError {
  constructor(message: string, code?: string) {
    super(message, 0, code);
    this.name = "FonbnkRouteError";
  }
}

export function isRecoverableFonbnkError(error: unknown): boolean {
  return (
    error instanceof FonbnkConfigurationError ||
    error instanceof FonbnkUnavailableError ||
    error instanceof FonbnkRouteError
  );
}

export function normalizeGhanaMomoAmount(amountGhs: number): number {
  return Math.round(Number(amountGhs));
}

export function validateGhanaMomoQuote(amountGhs: number): {
  valid: boolean;
  amountGhs: number;
  message?: string;
} {
  const raw = Number(amountGhs);
  if (isNaN(raw) || raw <= 0) {
    return { valid: false, amountGhs: 0, message: "Amount must be greater than 0" };
  }
  const rounded = normalizeGhanaMomoAmount(raw);
  if (rounded < 10 || rounded > 5976) {
    return {
      valid: false,
      amountGhs: rounded,
      message: "Amount must be between 10 and 5,976 GHS",
    };
  }
  return { valid: true, amountGhs: rounded };
}

export type FonbnkCarrierCode = "gh_mtn" | "gh_vodafone" | "gh_airtel_tigo";

export function mapNetworkToFonbnkCarrier(network: string): FonbnkCarrierCode {
  const normalized = network
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");
  if (normalized === "mtn") return "gh_mtn";
  if (["telecel", "vodafone", "vod"].includes(normalized)) return "gh_vodafone";
  if (["at", "airteltigo", "atl"].includes(normalized)) return "gh_airtel_tigo";
  throw new Error("Choose a supported Ghana mobile money network.");
}

export type FonbnkPayoutStatus = "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";

const FONBNK_COMPLETED_STATUSES = new Set(["payout_successful", "completed", "success"]);
const FONBNK_FAILED_STATUSES = new Set([
  "payout_failed",
  "failed",
  "declined",
  "deposit_invalid",
  "deposit_canceled",
  "deposit_cancelled",
  "deposit_expired",
  "refund_successful",
  "refunded",
  "refund_failed",
]);
const FONBNK_PROCESSING_STATUSES = new Set([
  "deposit_awaiting",
  "deposit_validating",
  "deposit_successful",
  "payout_pending",
  "refund_initiated",
  "refund_pending",
  "processing",
  "in_progress",
]);

export function mapFonbnkStatus(status: string): FonbnkPayoutStatus {
  const normalized = status.trim().toLowerCase();
  if (normalized === "pending" || normalized === "created") return "PENDING";
  if (FONBNK_COMPLETED_STATUSES.has(normalized)) return "COMPLETED";
  if (FONBNK_FAILED_STATUSES.has(normalized)) return "FAILED";
  if (FONBNK_PROCESSING_STATUSES.has(normalized)) return "PROCESSING";
  return "PROCESSING";
}

export function isFonbnkSandbox(): boolean {
  try {
    return new URL(getFonbnkConfig().baseUrl).hostname.includes("sandbox");
  } catch {
    return false;
  }
}

interface SignableRequest {
  method: string;
  path: string;
}

function signRequest({ method, path }: SignableRequest): Record<string, string> {
  const config = getFonbnkConfig();
  const timestamp = Date.now().toString();
  const endpoint = path;
  const message = `${timestamp}:${endpoint}`;
  const secretBytes = Buffer.from(config.clientSecret, "base64");
  const signature = createHmac("sha256", secretBytes).update(message).digest("base64");
  return {
    "x-client-id": config.clientId,
    "x-timestamp": timestamp,
    "x-signature": signature,
    "Content-Type": "application/json",
  };
}

async function fonbnkRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const config = getFonbnkConfig();
  const { method } = (init ?? {}) as { method?: string };
  const requestPath = path.startsWith("/") ? path : `/${path}`;
  const headers = signRequest({ method: method ?? "GET", path: requestPath });
  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}${requestPath}`, {
      ...init,
      method: method ?? "GET",
      headers,
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new FonbnkUnavailableError("Fonbnk is temporarily unavailable.");
  }

  let result: unknown = null;
  try {
    result = await response.json();
  } catch {
    // ignore
  }
  if (!response.ok) {
    const message =
      typeof (result as { message?: string; error?: string })?.message === "string"
        ? (result as { message: string }).message
        : typeof (result as { error?: string })?.error === "string"
          ? (result as { error: string }).error
          : `Fonbnk request failed with status ${response.status}`;
    const code =
      typeof (result as { errorCode?: unknown })?.errorCode === "string"
        ? (result as { errorCode: string }).errorCode
        : undefined;
    if (response.status >= 500 || response.status === 429)
      throw new FonbnkUnavailableError(message, code);
    if (response.status === 404 || response.status === 400 || response.status === 403) {
      throw new FonbnkRouteError(message, code);
    }
    throw new FonbnkError(message, response.status, code);
  }
  return result as T;
}

export interface FonbnkQuoteField {
  key: string;
  type?: string;
  label?: string;
  required?: boolean;
  defaultValue?: string;
  options?: Array<{ label?: string; value?: string }>;
  [key: string]: unknown;
}

export interface FonbnkQuoteCashout {
  amountBeforeFees?: number;
  amountAfterFees?: number;
  exchangeRate?: number;
  fees?: number;
  [key: string]: unknown;
}

export interface FonbnkQuoteSide {
  paymentChannel?: string;
  currencyType?: string;
  currencyCode?: string;
  transferType?: string;
  cashout?: FonbnkQuoteCashout;
  fieldsToCreateOrder?: FonbnkQuoteField[];
  [key: string]: unknown;
}

export interface FonbnkQuoteResponse {
  quoteId: string;
  quoteExpiresAt?: string;
  deposit?: FonbnkQuoteSide;
  payout?: FonbnkQuoteSide;
  [key: string]: unknown;
}

export interface FonbnkQuoteInput {
  payoutAmountGhs: number;
  carrierCode: FonbnkCarrierCode;
}

export async function getFonbnkQuote(input: FonbnkQuoteInput): Promise<FonbnkQuoteResponse> {
  const result = await fonbnkRequest<FonbnkQuoteResponse>("/api/v2/quote", {
    method: "POST",
    body: JSON.stringify({
      deposit: {
        paymentChannel: "crypto",
        currencyType: "crypto",
        currencyCode: "SOLANA_USDC",
      },
      payout: {
        paymentChannel: "mobile_money",
        currencyType: "fiat",
        currencyCode: "GHS",
        countryIsoCode: "GH",
        carrierCode: input.carrierCode,
        amount: input.payoutAmountGhs,
      },
    }),
  });
  console.info(
    `Fonbnk quote OK quoteId=${result.quoteId} depositAmount=${result.deposit?.cashout?.amountBeforeFees} payoutAmount=${result.payout?.cashout?.amountAfterFees} rate=${result.payout?.cashout?.exchangeRate} carrierCode=${input.carrierCode} expiresAt=${result.quoteExpiresAt}`,
  );
  return result;
}

export interface FonbnkOrder {
  id: string;
  status: string;
  orderParams: string;
  createdAt?: string;
  updatedAt?: string;
  expiresAt?: string;
  quoteUsed?: boolean;
  depositAmount?: number;
  payoutAmount?: number;
  depositCurrencyCode?: string;
  payoutCurrencyCode?: string;
  depositInstructions?: FonbnkDepositInstructions;
  raw: Record<string, unknown>;
}

export interface FonbnkDepositInstructions {
  recipientWalletAddress?: string;
  senderWalletAddress?: string;
  amountToSend?: number;
  instructionsText?: string;
}

interface FonbnkOrderRaw {
  _id?: string;
  status?: string;
  merchantOrderParams?: string;
  createdAt?: string;
  updatedAt?: string;
  expiresAt?: string;
  deposit?: {
    currencyCode?: string;
    cashout?: FonbnkQuoteCashout;
    transferInstructions?: {
      instructionsText?: string;
      transferDetails?: Array<{ id?: string; value?: unknown }>;
      [key: string]: unknown;
    };
    [key: string]: unknown;
  };
  payout?: {
    currencyCode?: string;
    cashout?: FonbnkQuoteCashout;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

function parseDepositInstructions(raw: FonbnkOrderRaw): FonbnkDepositInstructions | undefined {
  const instructions = raw.deposit?.transferInstructions;
  if (!instructions) return undefined;
  const details = new Map<string, unknown>();
  for (const item of instructions.transferDetails ?? []) {
    if (item?.id) details.set(item.id, item.value);
  }
  const amountToSendRaw = details.get("amountToSend");
  const amountToSend =
    typeof amountToSendRaw === "number"
      ? amountToSendRaw
      : typeof amountToSendRaw === "string" && amountToSendRaw.trim() !== ""
        ? Number(amountToSendRaw)
        : undefined;
  return {
    recipientWalletAddress:
      typeof details.get("recipientWalletAddress") === "string"
        ? (details.get("recipientWalletAddress") as string)
        : undefined,
    senderWalletAddress:
      typeof details.get("senderWalletAddress") === "string"
        ? (details.get("senderWalletAddress") as string)
        : undefined,
    amountToSend:
      amountToSend !== undefined && !Number.isNaN(amountToSend) ? amountToSend : undefined,
    instructionsText: instructions.instructionsText,
  };
}

function normalizeFonbnkOrder(payload: unknown): FonbnkOrder {
  const wrapped = payload as { order?: FonbnkOrderRaw; quoteUsed?: boolean } | null;
  const raw: FonbnkOrderRaw =
    wrapped && typeof wrapped === "object" && wrapped.order && typeof wrapped.order === "object"
      ? wrapped.order
      : ((payload ?? {}) as FonbnkOrderRaw);
  return {
    id: typeof raw._id === "string" ? raw._id : "",
    status: typeof raw.status === "string" ? raw.status : "",
    orderParams: typeof raw.merchantOrderParams === "string" ? raw.merchantOrderParams : "",
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : undefined,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : undefined,
    expiresAt: typeof raw.expiresAt === "string" ? raw.expiresAt : undefined,
    quoteUsed: wrapped?.quoteUsed,
    depositAmount: raw.deposit?.cashout?.amountBeforeFees,
    payoutAmount: raw.payout?.cashout?.amountAfterFees,
    depositCurrencyCode: raw.deposit?.currencyCode,
    payoutCurrencyCode: raw.payout?.currencyCode,
    depositInstructions: parseDepositInstructions(raw),
    raw: raw as Record<string, unknown>,
  };
}

export interface FonbnkOrderInput {
  quoteId: string;
  orderParams: string;
  userEmail: string;
  userCountryIsoCode: "GH";
  userIp: string;
  phoneNumber: string;
  carrierCode: FonbnkCarrierCode;
  payoutAmountGhs: number;
  senderWalletAddress?: string;
  sandboxForcedFlows?: boolean;
}

export async function createFonbnkOrder(input: FonbnkOrderInput): Promise<FonbnkOrder> {
  const fieldsToCreateOrder: Record<string, string> = {
    phoneNumber: input.phoneNumber,
    carrierCode: input.carrierCode,
  };
  if (input.senderWalletAddress) {
    fieldsToCreateOrder.blockchainWalletAddress = input.senderWalletAddress;
  }
  if (input.sandboxForcedFlows) {
    fieldsToCreateOrder.depositSandboxForcedFlow = "deposit_success";
    fieldsToCreateOrder.payoutSandboxForcedFlow = "payout_success";
  }
  const result = await fonbnkRequest<unknown>("/api/v2/order", {
    method: "POST",
    body: JSON.stringify({
      quoteId: input.quoteId,
      userEmail: input.userEmail,
      userCountryIsoCode: input.userCountryIsoCode,
      userIp: input.userIp,
      deposit: {
        paymentChannel: "crypto",
        currencyType: "crypto",
        currencyCode: "SOLANA_USDC",
      },
      payout: {
        paymentChannel: "mobile_money",
        currencyType: "fiat",
        currencyCode: "GHS",
        countryIsoCode: "GH",
        carrierCode: input.carrierCode,
        amount: input.payoutAmountGhs,
      },
      fieldsToCreateOrder,
      orderParams: input.orderParams,
    }),
  });
  const order = normalizeFonbnkOrder(result);
  console.info(
    `Fonbnk order OK orderId=${order.id} status=${order.status} orderParams=${order.orderParams} quoteUsed=${order.quoteUsed}`,
  );
  return order;
}

export async function getFonbnkOrder(orderParams: string): Promise<FonbnkOrder> {
  const result = await fonbnkRequest<unknown>(
    `/api/v2/order?orderParams=${encodeURIComponent(orderParams)}`,
  );
  return normalizeFonbnkOrder(result);
}

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function generateSandboxTransactionHash(seed: string): string {
  const bytes = Buffer.concat([
    createHash("sha256").update(seed, "utf8").digest(),
    createHash("sha256").update(`${seed}:confirm`, "utf8").digest(),
  ]);
  let value = BigInt(`0x${bytes.toString("hex")}`);
  let encoded = "";
  while (value > 0n) {
    encoded = BASE58_ALPHABET[Number(value % 58n)] + encoded;
    value /= 58n;
  }
  return encoded.padStart(88, "1");
}

export async function confirmFonbnkOrder(
  orderId: string,
  blockchainTransactionHash: string,
): Promise<FonbnkOrder> {
  const result = await fonbnkRequest<unknown>("/api/v2/order/confirm", {
    method: "POST",
    body: JSON.stringify({
      orderId,
      fieldsToConfirmOrder: { blockchainTransactionHash },
    }),
  });
  return normalizeFonbnkOrder(result);
}

export interface FonbnkWebhookPayload {
  event: string;
  data: {
    order: {
      _id: string;
      merchantOrderParams?: string;
      status: string;
      [key: string]: unknown;
    };
    [key: string]: unknown;
  };
}

export function computeFonbnkWebhookSignature(rawBody: Buffer, secret: string): string {
  const innerHex = createHash("sha256").update(secret, "utf8").digest("hex");
  return createHash("sha256").update(rawBody).update(innerHex, "utf8").digest("hex");
}

export function verifyFonbnkWebhookSignature(
  rawBody: Buffer,
  signature: string,
  secret: string,
): boolean {
  if (!signature || !secret) return false;
  const received = signature.trim();
  const expectedHex = computeFonbnkWebhookSignature(rawBody, secret);
  try {
    const expectedBuf = Buffer.from(expectedHex, "utf8");
    const receivedBuf = Buffer.from(received.toLowerCase(), "utf8");
    if (expectedBuf.length === receivedBuf.length && timingSafeEqual(expectedBuf, receivedBuf)) {
      return true;
    }
  } catch {
    return false;
  }
  const legacy = createHmac("sha256", Buffer.from(secret, "base64"))
    .update(rawBody)
    .digest("base64");
  try {
    const expectedBuf = Buffer.from(legacy, "utf8");
    const receivedBuf = Buffer.from(received, "utf8");
    return expectedBuf.length === receivedBuf.length && timingSafeEqual(expectedBuf, receivedBuf);
  } catch {
    return false;
  }
}
