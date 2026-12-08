const PROFILE_KEY_PREFIX = "gifto:sender-name:";

export function formatWalletAddress(walletAddress: string): string {
  if (walletAddress.length <= 12) return walletAddress;
  return `${walletAddress.slice(0, 4)}…${walletAddress.slice(-4)}`;
}

export function normalizeSenderDisplayName(value: string): string {
  const name = value.trim();
  if (!name) throw new Error("Enter your name.");
  if (name.length > 80) throw new Error("Your name must be 80 characters or fewer.");
  return name;
}

export function readSenderDisplayName(walletAddress: string): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(`${PROFILE_KEY_PREFIX}${walletAddress}`) || "";
  } catch {
    return "";
  }
}

export function saveSenderDisplayName(walletAddress: string, value: string): string {
  const name = normalizeSenderDisplayName(value);
  if (typeof window === "undefined") throw new Error("Browser storage is unavailable.");
  try {
    window.localStorage.setItem(`${PROFILE_KEY_PREFIX}${walletAddress}`, name);
  } catch {
    throw new Error("Browser storage is unavailable. Check your browser settings and try again.");
  }
  return name;
}
