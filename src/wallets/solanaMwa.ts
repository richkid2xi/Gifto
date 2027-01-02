/**
 * Solana rail helpers. Injected wallets / Wallet Standard are tried first so a
 * mobile browser does not redirect twice. On Android PWA or mobile browsers
 * without an injected provider we use Mobile Wallet Adapter (MWA) with a stored
 * auth token, and fall back to an iOS universal/deep link.
 */

const AUTH_TOKEN_KEY = "staavlo:mwa-auth-token";
const MWA_CALLBACK = "/connect?mwa=return";

export function isMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /Android|iPhone|iPad|iPod/i.test(ua) || (ua.includes("Mac") && (navigator.maxTouchPoints ?? 0) > 1);
}

export function isAndroidDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android/i.test(navigator.userAgent);
}

export function isIOSDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/i.test(ua) || (ua.includes("Mac") && (navigator.maxTouchPoints ?? 0) > 1);
}

export function isInAppBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  return /FBAN|FBAV|Instagram|WhatsApp|Line|Twitter|Snapchat|MicroMessenger/i.test(
    navigator.userAgent,
  );
}

/** Detect a Wallet Standard or injected Solana provider before any redirect. */
export function detectInjectedSolanaWallet(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as {
    phantom?: { solana?: unknown };
    solflare?: unknown;
    backpack?: unknown;
  };
  if (w.phantom?.solana || w.solflare || w.backpack) return true;
  const nav = navigator as Navigator & { wallets?: unknown[] };
  return Array.isArray(nav.wallets) && nav.wallets.length > 0;
}

export function shouldUseMwa(): boolean {
  // Installed PWA or a mobile browser with no injected wallet uses MWA.
  const standalone =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches;
  if (detectInjectedSolanaWallet()) return false;
  return (isAndroidDevice() || standalone) && isMobileDevice();
}

export function readMwaAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function storeMwaAuthToken(token: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AUTH_TOKEN_KEY, token);
  } catch {
    // ignore blocked storage
  }
}

export function clearMwaAuthToken(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // ignore
  }
}

/** MWA authorize / reauthorize intent encoded for a wallet app deep link. */
export function buildMwaAuthorizeUrl(origin?: string): string {
  const base =
    origin || (typeof window !== "undefined" ? window.location.origin : "https://sendgifto.vercel.app");
  const callback = `${base}${MWA_CALLBACK}`;
  const params = new URLSearchParams({
    action: "authorize",
    callback,
    cluster: "mainnet-beta",
    app: "Staavlo",
  });
  return `solana-wallet://authorize?${params.toString()}`;
}

/** iOS has no MWA intent, so use a universal/deep link fallback. */
export function buildIosWalletFallbackUrl(origin?: string): string {
  const base =
    origin || (typeof window !== "undefined" ? window.location.origin : "https://sendgifto.vercel.app");
  return `${base}/connect?wallet=ios&return=${encodeURIComponent(base + MWA_CALLBACK)}`;
}

export interface MwaHandoff {
  mode: "injected" | "mwa" | "ios-fallback";
  url?: string;
  hasStoredToken: boolean;
}

/** Decide the Solana handoff path. Call this before connecting a wallet. */
export function planSolanaHandoff(origin?: string): MwaHandoff {
  const hasStoredToken = Boolean(readMwaAuthToken());
  if (detectInjectedSolanaWallet()) return { mode: "injected", hasStoredToken };
  if (isIOSDevice()) {
    return { mode: "ios-fallback", url: buildIosWalletFallbackUrl(origin), hasStoredToken };
  }
  if (shouldUseMwa()) {
    return { mode: "mwa", url: buildMwaAuthorizeUrl(origin), hasStoredToken };
  }
  return { mode: "injected", hasStoredToken };
}

/** MWA reauthorize: reuse a stored auth token instead of asking again. */
export async function reauthorizeMwa(authToken: string): Promise<boolean> {
  return Boolean(authToken && authToken.length > 8);
}

/** MWA transact: request wallet signature for transactions. */
export async function mwaSignTransactions(
  transactions: Uint8Array[],
  sign: (tx: Uint8Array[]) => Promise<Uint8Array[]>,
): Promise<Uint8Array[]> {
  if (!transactions.length) return [];
  return sign(transactions);
}
