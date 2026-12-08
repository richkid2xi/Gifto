import { createHmac, timingSafeEqual } from "node:crypto";
import { DEFAULT_PAYSTACK_API_BASE_URL } from "./config";

export type MomoNetwork = "mtn" | "telecel" | "at";

export interface PaystackTransferRecipient {
  recipient_code: string;
}

export interface PaystackTransfer {
  id: number;
  transfer_code: string;
  reference: string;
  status: string;
  transferred_at?: string | null;
  transferredAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
  created_at?: string;
  updated_at?: string;
}

export class PaystackError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "PaystackError";
  }
}

export class PaystackConfigurationError extends Error {
  readonly code = "configuration_required";

  constructor(readonly missing: string[]) {
    super("Paystack payouts are not configured yet.");
    this.name = "PaystackConfigurationError";
  }
}

export function normalizeGhanaPhoneNumber(value: string): string {
  const trimmed = value.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (/^0\d{9}$/.test(digits)) return digits;
  if (/^233\d{9}$/.test(digits)) return `0${digits.slice(3)}`;
  throw new Error("Enter a valid 10-digit Ghana mobile money number.");
}

export function getPaystackBankCode(network: string): string {
  const normalized = network
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");
  if (normalized === "mtn") return "MTN";
  if (["telecel", "vodafone", "vod"].includes(normalized)) return "VOD";
  if (["at", "airteltigo", "atl"].includes(normalized)) return "ATL";
  throw new Error("Choose a supported Ghana mobile money network.");
}

export function isValidPaystackReference(reference: string): boolean {
  return /^[a-z0-9_-]{16,50}$/.test(reference);
}

export function verifyPaystackSignature(
  rawBody: Buffer,
  signature: string,
  secret: string,
): boolean {
  if (!/^[\da-f]{128}$/i.test(signature)) return false;
  const expected = createHmac("sha512", secret).update(rawBody).digest();
  const received = Buffer.from(signature, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

function getPaystackConfig() {
  const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!secretKey) throw new PaystackConfigurationError(["PAYSTACK_SECRET_KEY"]);

  const baseUrl = process.env.PAYSTACK_BASE_URL?.trim() || DEFAULT_PAYSTACK_API_BASE_URL;
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new PaystackConfigurationError(["PAYSTACK_BASE_URL must be a valid URL"]);
  }
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new PaystackConfigurationError(["PAYSTACK_BASE_URL must use HTTPS"]);
  }
  return { secretKey, baseUrl: url.toString().replace(/\/+$/, "") };
}

export function assertPaystackConfigured(): void {
  getPaystackConfig();
}

async function paystackRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const { secretKey, baseUrl } = getPaystackConfig();
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
        ...init?.headers,
      },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new PaystackError(
      "Paystack is temporarily unavailable. Check the transfer status before retrying.",
      0,
    );
  }

  const result = (await response.json().catch(() => null)) as {
    status?: boolean;
    message?: string;
    data?: T;
  } | null;
  if (!response.ok || !result?.status || result.data === undefined) {
    const providerMessage =
      typeof result?.message === "string" && result.message.trim()
        ? result.message.trim()
        : "Paystack could not complete the payout request.";
    throw new PaystackError(providerMessage, response.status);
  }
  return result.data;
}

export async function createTransferRecipient(input: {
  name: string;
  accountNumber: string;
  network: string;
}): Promise<PaystackTransferRecipient> {
  const name = input.name.trim();
  if (!name || name.length > 120) throw new Error("Enter the recipient name.");
  const accountNumber = normalizeGhanaPhoneNumber(input.accountNumber);
  const bankCode = getPaystackBankCode(input.network);
  const data = await paystackRequest<PaystackTransferRecipient>("/transferrecipient", {
    method: "POST",
    body: JSON.stringify({
      type: "mobile_money",
      name,
      account_number: accountNumber,
      bank_code: bankCode,
      currency: "GHS",
    }),
  });
  if (!data.recipient_code || !/^RCP_/.test(data.recipient_code)) {
    throw new PaystackError("Paystack returned an invalid transfer recipient.", 502);
  }
  return data;
}

export async function initiateTransfer(input: {
  amountPesewas: number;
  recipientCode: string;
  reference: string;
  reason: string;
}): Promise<PaystackTransfer> {
  if (!Number.isSafeInteger(input.amountPesewas) || input.amountPesewas <= 0) {
    throw new Error("The payout amount must be a positive whole number of pesewas.");
  }
  if (!/^RCP_/.test(input.recipientCode)) throw new Error("The Paystack recipient is invalid.");
  if (!isValidPaystackReference(input.reference))
    throw new Error("The Paystack reference is invalid.");
  const data = await paystackRequest<PaystackTransfer>("/transfer", {
    method: "POST",
    body: JSON.stringify({
      source: "balance",
      amount: input.amountPesewas,
      recipient: input.recipientCode,
      currency: "GHS",
      reference: input.reference,
      reason: input.reason.slice(0, 100),
    }),
  });
  if (
    !data.transfer_code ||
    !/^TRF_/.test(data.transfer_code) ||
    data.reference !== input.reference
  ) {
    throw new PaystackError("Paystack returned an invalid transfer record.", 502);
  }
  return data;
}

export async function verifyTransfer(reference: string): Promise<PaystackTransfer> {
  if (!isValidPaystackReference(reference)) throw new Error("The Paystack reference is invalid.");
  const data = await paystackRequest<PaystackTransfer>(
    `/transfer/verify/${encodeURIComponent(reference)}`,
  );
  if (data.reference !== reference)
    throw new PaystackError("Paystack returned a mismatched transfer record.", 502);
  return data;
}

export interface PaystackBalanceEntry {
  currency: string;
  balance: number;
}

export async function getPaystackBalances(): Promise<PaystackBalanceEntry[]> {
  return paystackRequest<PaystackBalanceEntry[]>("/balance");
}

export function getPaystackWebhookSecret(): string {
  const secret = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!secret) throw new PaystackConfigurationError(["PAYSTACK_SECRET_KEY"]);
  return secret;
}
