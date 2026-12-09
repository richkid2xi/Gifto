export class JupiterConfigurationError extends Error {
  readonly code = "configuration_required";

  constructor(readonly missing: string[]) {
    super("Jupiter swaps are not configured yet.");
    this.name = "JupiterConfigurationError";
  }
}

export interface JupiterConfig {
  baseUrl: string;
  apiKey: string;
}

export function getJupiterConfig(): JupiterConfig {
  const baseUrl =
    process.env.JUPITER_BASE_URL?.trim() || "https://api.jup.ag/swap/v2";
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new JupiterConfigurationError(["JUPITER_BASE_URL must be a valid URL"]);
  }
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new JupiterConfigurationError(["JUPITER_BASE_URL must use HTTPS"]);
  }

  const apiKey = process.env.JUPITER_API_KEY?.trim() || "";

  return {
    baseUrl: url.toString().replace(/\/+$/, ""),
    apiKey,
  };
}

export function assertJupiterConfigured(): void {
  getJupiterConfig();
}

export function isJupiterConfigured(): boolean {
  try {
    getJupiterConfig();
    return true;
  } catch {
    return false;
  }
}