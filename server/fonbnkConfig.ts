export class FonbnkConfigurationError extends Error {
  readonly code = "configuration_required";

  constructor(readonly missing: string[]) {
    super("Fonbnk payouts are not configured yet.");
    this.name = "FonbnkConfigurationError";
  }
}

export interface FonbnkConfig {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  webhookSecret: string;
  fallbackToPaystack: boolean;
}

export function getFonbnkConfig(): FonbnkConfig {
  const baseUrl =
    process.env.FONBNK_BASE_URL?.trim() || "https://sandbox-api.fonbnk.com";
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new FonbnkConfigurationError(["FONBNK_BASE_URL must be a valid URL"]);
  }
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new FonbnkConfigurationError(["FONBNK_BASE_URL must use HTTPS"]);
  }

  const clientId = process.env.FONBNK_CLIENT_ID?.trim();
  const clientSecret = process.env.FONBNK_CLIENT_SECRET?.trim();
  const webhookSecret = process.env.FONBNK_WEBHOOK_SECRET?.trim();

  const fallbackEnv = process.env.FONBNK_FALLBACK_TO_PAYSTACK?.trim().toLowerCase();
  const fallbackToPaystack = fallbackEnv === "false" ? false : true;

  const missing: string[] = [];
  if (!clientId) missing.push("FONBNK_CLIENT_ID");
  if (!clientSecret) missing.push("FONBNK_CLIENT_SECRET");
  if (!webhookSecret) missing.push("FONBNK_WEBHOOK_SECRET");
  if (missing.length > 0) {
    throw new FonbnkConfigurationError(missing);
  }

  return {
    baseUrl: url.toString().replace(/\/+$/, ""),
    clientId: clientId!,
    clientSecret: clientSecret!,
    webhookSecret: webhookSecret!,
    fallbackToPaystack,
  };
}

export function assertFonbnkConfigured(): void {
  getFonbnkConfig();
}

export function getFonbnkWebhookSecret(): string {
  const webhookSecret = process.env.FONBNK_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    throw new FonbnkConfigurationError(["FONBNK_WEBHOOK_SECRET"]);
  }
  return webhookSecret;
}

export function isFonbnkConfigured(): boolean {
  try {
    getFonbnkConfig();
    return true;
  } catch {
    return false;
  }
}