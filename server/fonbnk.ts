import { createHmac, timingSafeEqual } from "node:crypto";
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
  constructor(message: string) {
    super(message, 0, "fonbnk_unavailable");
    this.name = "FonbnkUnavailableError";
  }
}

export class FonbnkRouteError extends FonbnkError {
  constructor(message: string) {
    super(message, 0, "fonbnk_route_error");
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

export function validateGhanaMomoQuote(amountGhs: number): { valid: boolean; message?: string } {
  const amountGhsNum = Number(amountGhs);
  if (isNaN(amountGhsNum) || amountGhsNum <= 0) {
    return { valid: false, message: "Amount must be greater than 0" };
  }
  // Ghana Mobile Money off-ramp bounds: $1–$500 USD / 10–5,976 GHS
  // Approximate conversion: 1 USD ≈ 1300 GHS, so $1–$500 ≈ 1300–650,000 GHS
  // But the spec says 10–5,976 GHS, so we enforce that range
  if (amountGhsNum < 10 || amountGhsNum > 5976) {
    return { valid: false, message: "Amount must be between 10 and 5,976 GHS" };
  }
  // Round to whole units (step: 1, supportsDecimals: false)
  if (amountGhsNum !== Math.round(amountGhsNum)) {
    return { valid: false, message: "Amount must be a whole number of GHS" };
  }
  return { valid: true };
}

export type FonbnkCarrierCode = "gh_mtn" | "gh_vodafone" | "gh_airtel_tigo";

export function mapNetworkToFonbnkCarrier(network: string): FonbnkCarrierCode {
  const normalized = network.trim().toLowerCase().replace(/[\s_-]/g, "");
  if (normalized === "mtn") return "gh_mtn";
  if (["telecel", "vodafone", "vod"].includes(normalized)) return "gh_vodafone";
  if (["at", "airteltigo", "atl"].includes(normalized)) return "gh_airtel_tigo";
  throw new Error("Choose a supported Ghana mobile money network.");
}

export type FonbnkPayoutStatus = "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";

export function mapFonbnkStatus(status: string): FonbnkPayoutStatus {
  const normalized = status.toLowerCase();
  if (normalized === "pending" || normalized === "created") return "PENDING";
  if (normalized === "processing" || normalized === "in_progress") return "PROCESSING";
  if (normalized === "payout_successful" || normalized === "completed" || normalized === "success") return "COMPLETED";
  if (normalized === "refund_successful" || normalized === "refunded") return "COMPLETED";
  if (normalized === "payout_failed" || normalized === "failed" || normalized === "declined") return "FAILED";
  if (normalized === "refund_failed") return "FAILED";
  return "FAILED";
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
    if (response.status >= 500 || response.status === 429) throw new FonbnkUnavailableError(message);
    if (response.status === 404 || response.status === 400 || response.status === 403) {
      throw new FonbnkRouteError(message);
    }
    throw new FonbnkError(message, response.status);
  }
  return result as T;
}

export interface FonbnkQuoteRequest {
  amount: number;
  currencyCode: "GHS";
  countryIsoCode: "GH";
  paymentChannel: "mobile_money";
  carrierCode: "gh_mtn" | "gh_vodafone" | "gh_airtel_tigo";
}

export interface FonbnkQuoteResponse {
  id: string;
  amount: number;
  currencyCode: string;
  countryIsoCode: string;
  carrierCode: string;
  fees: number;
  totalAmount: number;
  rate: number;
  estimatedTimeMinutes: number;
  expiresAt: string;
  [key: string]: unknown;
}

export async function getFonbnkQuote(input: FonbnkQuoteRequest): Promise<FonbnkQuoteResponse> {
  const result = await fonbnkRequest<FonbnkQuoteResponse>("/api/v2/quote", {
    method: "POST",
    body: JSON.stringify(input),
  });
  console.info(
    `Fonbnk quote OK quoteId=${result.id} amount=${result.amount} currencyCode=${result.currencyCode} carrierCode=${result.carrierCode} rate=${result.rate} totalAmount=${result.totalAmount} fees=${result.fees} expiresAt=${result.expiresAt}`,
  );
  return result;
}

export interface FonbnkOrderRequest {
  orderParams: string;
  amount: number;
  currencyCode: "GHS";
  countryIsoCode: "GH";
  phoneNumber: string;
  carrierCode: "gh_mtn" | "gh_vodafone" | "gh_airtel_tigo";
  paymentChannel: "mobile_money";
  metadata?: Record<string, string>;
}

export interface FonbnkOrderResponse {
  id: string;
  orderParams: string;
  status: string;
  amount: number;
  currencyCode: string;
  countryIsoCode: string;
  phoneNumber: string;
  carrierCode: string;
  createdAt: string;
  updatedAt: string;
  [key: string]: unknown;
}

export async function createFonbnkOrder(input: FonbnkOrderRequest): Promise<FonbnkOrderResponse> {
  return fonbnkRequest<FonbnkOrderResponse>("/api/v2/order", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function getFonbnkOrder(orderParams: string): Promise<FonbnkOrderResponse> {
  return fonbnkRequest<FonbnkOrderResponse>(`/api/v2/order?orderParams=${encodeURIComponent(orderParams)}`);
}

export interface FonbnkWebhookPayload {
  event: string;
  data: {
    id: string;
    orderParams: string;
    status: string;
    amount: number;
    currencyCode: string;
    phoneNumber: string;
    carrierCode: string;
    [key: string]: unknown;
  };
}

export function verifyFonbnkWebhookSignature(
  rawBody: Buffer,
  signature: string,
  secret: string,
): boolean {
  if (!signature || !secret) return false;
  const expected = createHmac("sha256", Buffer.from(secret, "base64")).update(rawBody).digest("base64");
  try {
    const expectedBuf = Buffer.from(expected, "base64");
    const receivedBuf = Buffer.from(signature.trim(), "base64");
    return expectedBuf.length === receivedBuf.length && timingSafeEqual(expectedBuf, receivedBuf);
  } catch {
    return false;
  }
}