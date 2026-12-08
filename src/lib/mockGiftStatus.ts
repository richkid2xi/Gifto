export type MockGiftStatus = "Waiting" | "Opened" | "Claimed" | "Paid out" | "Expired" | "Refunded";

type MockGiftProgress = {
  status: MockGiftStatus;
  updatedAt: string;
  payoutDurationMinutes?: number;
};

const storageKey = "gifto:mock-gift-statuses";
const validStatuses: MockGiftStatus[] = [
  "Waiting",
  "Opened",
  "Claimed",
  "Paid out",
  "Expired",
  "Refunded",
];

function isMockGiftProgress(value: unknown): value is MockGiftProgress {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.status === "string" &&
    validStatuses.includes(entry.status as MockGiftStatus) &&
    typeof entry.updatedAt === "string" &&
    (entry.payoutDurationMinutes === undefined ||
      (typeof entry.payoutDurationMinutes === "number" && entry.payoutDurationMinutes > 0))
  );
}

function readProgress(): Record<string, MockGiftProgress> {
  if (typeof window === "undefined") return {};
  const stored = window.localStorage.getItem(storageKey);
  if (!stored) return {};
  const parsed: unknown = JSON.parse(stored);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Saved gift statuses are invalid.");
  }
  const entries = Object.entries(parsed);
  if (!entries.every(([id, progress]) => id.length > 0 && isMockGiftProgress(progress))) {
    throw new Error("Saved gift statuses are invalid.");
  }
  return parsed as Record<string, MockGiftProgress>;
}

export function getMockGiftProgress(giftId: string): MockGiftProgress | null {
  return readProgress()[giftId] || null;
}

export function getMockPayoutDurations(): number[] {
  return Object.values(readProgress())
    .map((progress) => progress.payoutDurationMinutes)
    .filter(
      (duration): duration is number =>
        typeof duration === "number" && Number.isFinite(duration) && duration > 0,
    );
}

export function markMockGiftPaidOut(giftId: string, durationMs: number): void {
  if (!Number.isFinite(durationMs) || durationMs <= 0)
    throw new Error("Payout duration must be greater than zero.");
  const next = {
    ...readProgress(),
    [giftId]: {
      status: "Paid out" as const,
      updatedAt: new Date().toISOString(),
      payoutDurationMinutes: durationMs / 60_000,
    },
  };
  window.localStorage.setItem(storageKey, JSON.stringify(next));
  window.dispatchEvent(new Event("gifto:gift-status-update"));
}
