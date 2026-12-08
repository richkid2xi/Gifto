import type { GiftAsset } from "./giftoApi";

export interface TokenConfig {
  asset: GiftAsset;
  name: string;
  symbol: string;
  coingeckoId: string;
  enabledInUi: boolean;
  mintEnvVar?: string;
  defaultMint?: string;
}

export const TOKEN_REGISTRY: ReadonlyArray<TokenConfig> = [
  {
    asset: "SOL",
    name: "Solana",
    symbol: "SOL",
    coingeckoId: "solana",
    enabledInUi: true,
  },
  {
    asset: "USDC",
    name: "USD Coin",
    symbol: "USDC",
    coingeckoId: "usd-coin",
    enabledInUi: true,
    mintEnvVar: "SOLANA_USDC_MINT",
    defaultMint: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
  },
  {
    asset: "PYTH",
    name: "Pyth",
    symbol: "PYTH",
    coingeckoId: "pyth-network",
    enabledInUi: false,
    mintEnvVar: "SOLANA_PYTH_MINT",
  },
] as const;

export const UI_ENABLED_ASSETS = TOKEN_REGISTRY.filter((t) => t.enabledInUi).map(
  (t) => t.asset,
) as ReadonlyArray<GiftAsset>;

export function getTokenConfig(asset: GiftAsset): TokenConfig | undefined {
  return TOKEN_REGISTRY.find((t) => t.asset === asset);
}

export function isAssetUiEnabled(asset: GiftAsset): boolean {
  return TOKEN_REGISTRY.find((t) => t.asset === asset)?.enabledInUi ?? false;
}

export function getUiEnabledAssets(): ReadonlyArray<GiftAsset> {
  return UI_ENABLED_ASSETS;
}
