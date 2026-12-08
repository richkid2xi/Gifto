export const DEFAULT_COINGECKO_API_BASE_URL = "https://pro-api.coingecko.com/api/v3";
export const DEFAULT_COINGECKO_API_KEY_HEADER = "x-cg-pro-api-key";
export const DEFAULT_PAYSTACK_API_BASE_URL = "https://api.paystack.co";
export const DEFAULT_DISPLAY_CURRENCIES = "ghs,usd";

export const COINGECKO_COIN_IDS = {
  SOL: "solana",
  USDC: "usd-coin",
  PYTH: "pyth-network",
} as const;

export const SOLANA_DEVNET_USDC_MINT = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";

export type CoinGeckoRawPrices = Record<string, Record<string, number>>;

export interface CoinGeckoMarketData {
  prices: Record<string, Record<string, number>>;
  updatedAt: string;
  source: string;
  stalenessSeconds: number;
  liquidityWarnings: string[];
}
