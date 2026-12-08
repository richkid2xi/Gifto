import type { MockGiftStatus } from "./mockGiftStatus";

export type MockHealth = "Liquid" | "Thin" | "Risky";

export interface MockGiftRecord {
  id: string;
  name: string;
  amount: number;
  token: string;
  lockedRate: number;
  feeAmount: number;
  status: MockGiftStatus;
  date: string;
  message: string;
  pinProtected: boolean;
  pinCode?: string;
  expiry: string;
  payoutDurationMinutes?: number;
  transactionUrl?: string;
}

export interface MockTokenBalance {
  symbol: string;
  name: string;
  balance: string;
  valueGhs: number;
  change: string;
  health: MockHealth;
}

export interface MockActivityEvent {
  id: string;
  title: string;
  time: string;
  kind: "gift" | "paid" | "rate";
}

export const mockProfile = {
  name: "Kweku B.",
  firstName: "Kweku",
  email: "kweku@email.com",
};

export const mockWalletAddress = "7xK4mN6r8sP2uV9wQ1eY5aC3dF2q9";
export const mockExchangeRate = 11.8;
export const mockServiceFeeRate = 0.025;
export const mockDeliveryFeeRate = 0.02;
export const mockNetworkReserveSol = 0.84;
export const mockExpiryOptions = ["24 hours", "3 days", "7 days"];

export const mockGifts: MockGiftRecord[] = [
  {
    id: "GFT-2048",
    name: "Ama Mensah",
    amount: 382,
    token: "USDC",
    lockedRate: 11.27,
    feeAmount: 18,
    status: "Opened",
    date: "Today, 10:42",
    message: "For all the ways you show up. Enjoy something nice.",
    pinProtected: false,
    expiry: "3 days",
  },
  {
    id: "GFT-2047",
    name: "Kofi Owusu",
    amount: 250,
    token: "USDC",
    lockedRate: 11.8,
    feeAmount: 11.25,
    status: "Paid out",
    date: "Yesterday",
    message: "A little something for you.",
    pinProtected: true,
    pinCode: "4916",
    expiry: "3 days",
    payoutDurationMinutes: 4.2,
  },
  {
    id: "GFT-2046",
    name: "Esi Boateng",
    amount: 120,
    token: "USDC",
    lockedRate: 11.8,
    feeAmount: 5.4,
    status: "Waiting",
    date: "18 Jun",
    message: "Thinking of you.",
    pinProtected: false,
    expiry: "7 days",
  },
  {
    id: "GFT-2045",
    name: "Kojo Asare",
    amount: 540,
    token: "USDC",
    lockedRate: 11.8,
    feeAmount: 24.3,
    status: "Paid out",
    date: "16 Jun",
    message: "Enjoy this gift.",
    pinProtected: true,
    pinCode: "8602",
    expiry: "3 days",
    payoutDurationMinutes: 3.8,
  },
  {
    id: "GFT-2044",
    name: "Abena Osei",
    amount: 80,
    token: "USDC",
    lockedRate: 11.8,
    feeAmount: 3.6,
    status: "Refunded",
    date: "12 Jun",
    message: "With love.",
    pinProtected: false,
    expiry: "24 hours",
  },
];

export const mockTokens: MockTokenBalance[] = [
  {
    symbol: "USDC",
    name: "USD Coin",
    balance: "1,204.82",
    valueGhs: 18_742,
    change: "+0.1%",
    health: "Liquid",
  },
  {
    symbol: "SOL",
    name: "Solana",
    balance: "8.42",
    valueGhs: 8_265,
    change: "+2.4%",
    health: "Liquid",
  },
];

export const mockActivityEvents: MockActivityEvent[] = [
  { id: "gift-opened", title: "Ama opened your gift", time: "2 min ago", kind: "gift" },
  { id: "gift-paid", title: "Kofi received GH¢250", time: "18 min ago", kind: "paid" },
  { id: "rate-locked", title: "Your rate was locked", time: "1 hr ago", kind: "rate" },
  { id: "gift-expiry", title: "Esi’s gift expires tomorrow", time: "3 hrs ago", kind: "gift" },
];

export function summarizeGifts(gifts: MockGiftRecord[]) {
  const activeGifts = gifts.filter(
    (gift) => gift.status !== "Refunded" && gift.status !== "Expired",
  );
  const deliveredGifts = activeGifts.filter((gift) => gift.status === "Paid out");
  const pendingGifts = activeGifts.filter(
    (gift) => gift.status === "Waiting" || gift.status === "Opened" || gift.status === "Claimed",
  );
  const total = (records: MockGiftRecord[]) => records.reduce((sum, gift) => sum + gift.amount, 0);

  return {
    totalSentGhs: total(activeGifts),
    pendingGhs: total(pendingGifts),
    deliveredGhs: total(deliveredGifts),
    deliveryRate: activeGifts.length
      ? Math.round((deliveredGifts.length / activeGifts.length) * 100)
      : 0,
    pendingCount: pendingGifts.length,
    deliveredCount: deliveredGifts.length,
    activeCount: activeGifts.length,
  };
}

export function getAverageDeliveryMinutes(
  gifts: MockGiftRecord[],
  dynamicDurations: number[] = [],
): number | null {
  const durations = [
    ...gifts.flatMap((gift) =>
      gift.status === "Paid out" && typeof gift.payoutDurationMinutes === "number"
        ? [gift.payoutDurationMinutes]
        : [],
    ),
    ...dynamicDurations,
  ].filter((duration) => Number.isFinite(duration) && duration > 0);
  if (!durations.length) return null;
  return durations.reduce((sum, duration) => sum + duration, 0) / durations.length;
}
