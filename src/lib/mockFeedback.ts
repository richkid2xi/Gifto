export interface MockGiftFeedback {
  giftId: string;
  senderName: string;
  recipientName: string;
  message?: string;
  reaction?: string;
  rating?: number;
  updatedAt: string;
}

const storageKey = "gifto:mock-gift-feedback";

function isMockGiftFeedback(value: unknown): value is MockGiftFeedback {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.giftId === "string" &&
    typeof entry.senderName === "string" &&
    typeof entry.recipientName === "string" &&
    typeof entry.updatedAt === "string" &&
    (entry.message === undefined || typeof entry.message === "string") &&
    (entry.reaction === undefined || typeof entry.reaction === "string") &&
    (entry.rating === undefined ||
      (typeof entry.rating === "number" && entry.rating >= 1 && entry.rating <= 5))
  );
}

export function getMockGiftFeedback(): MockGiftFeedback[] {
  if (typeof window === "undefined") return [];
  const stored = window.localStorage.getItem(storageKey);
  if (!stored) return [];
  const parsed: unknown = JSON.parse(stored);
  if (!Array.isArray(parsed) || !parsed.every(isMockGiftFeedback)) {
    throw new Error("Saved gift feedback is invalid.");
  }
  return parsed;
}

export function getMockGiftFeedbackForGift(giftId: string): MockGiftFeedback | null {
  return getMockGiftFeedback().find((feedback) => feedback.giftId === giftId) || null;
}

export function saveMockGiftFeedback(feedback: MockGiftFeedback): void {
  const feedbackByGift = getMockGiftFeedback().filter((entry) => entry.giftId !== feedback.giftId);
  window.localStorage.setItem(storageKey, JSON.stringify([...feedbackByGift, feedback]));
  window.dispatchEvent(new Event("gifto:feedback-update"));
}
