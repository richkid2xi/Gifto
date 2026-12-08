import { mockDeliveryFeeRate, mockExchangeRate, mockServiceFeeRate } from "./mockAppData";

export type MockGiftDraft = {
  id: string;
  token: string;
  amount: number;
  recipient: string;
  message: string;
  pinProtected: boolean;
  pinCode: string;
  claimToken?: string;
  transactionSignature?: string;
  escrowAddress?: string;
  lockedRate?: number;
  amountToken?: string;
  expiry: string;
  feePayer: "sender" | "gift";
  created: boolean;
};

const storageKey = "gifto:mock-gift-draft";

const defaultDraft: MockGiftDraft = {
  id: "GFT-2049",
  token: "USDC",
  amount: 400,
  recipient: "Ama",
  message: "For all the ways you show up. Enjoy something nice.",
  pinProtected: false,
  pinCode: "",
  expiry: "3 days",
  feePayer: "gift",
  created: false,
};

export function generateGiftPinCode(currentPin = ""): string {
  if (typeof window === "undefined" || !window.crypto?.getRandomValues) {
    throw new Error("Secure PIN generation is not available in this browser.");
  }
  const values = new Uint32Array(1);
  const upperBound = Math.floor(0x100000000 / 10_000) * 10_000;
  let pin = "";
  do {
    window.crypto.getRandomValues(values);
    if (values[0] < upperBound) pin = String(values[0] % 10_000).padStart(4, "0");
  } while (!pin || pin === currentPin);
  return pin;
}

export function createMockGiftDraft(): MockGiftDraft {
  return { ...defaultDraft, id: `draft-${crypto.randomUUID()}`, pinCode: "", created: false };
}

function persistDraftWithoutPin(draft: MockGiftDraft) {
  const { pinCode: _pinCode, ...safeDraft } = draft;
  if (typeof window !== "undefined") {
    window.localStorage.setItem(storageKey, JSON.stringify(safeDraft));
    window.sessionStorage.removeItem(storageKey);
  }
}

export function readMockGiftDraft(): MockGiftDraft {
  if (typeof window === "undefined") return defaultDraft;
  let stored = window.localStorage.getItem(storageKey);
  let migratedFromSession = false;
  if (!stored) {
    stored = window.sessionStorage.getItem(storageKey);
    if (stored) {
      window.localStorage.setItem(storageKey, stored);
      migratedFromSession = true;
    }
  }
  if (!stored) return defaultDraft;
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    throw new Error("Saved gift draft is not valid JSON.");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Saved gift draft has an invalid shape.");
  }
  const draft = { ...defaultDraft, ...parsed } as MockGiftDraft;
  if (
    typeof draft.id !== "string" ||
    typeof draft.amount !== "number" ||
    typeof draft.pinProtected !== "boolean" ||
    typeof draft.pinCode !== "string" ||
    typeof draft.created !== "boolean"
  ) {
    throw new Error("Saved gift draft is missing required fields.");
  }
  if (migratedFromSession && !draft.created) draft.pinProtected = false;
  if (draft.created) {
    draft.pinCode = "";
  } else if (draft.pinProtected && !draft.pinCode) {
    draft.pinCode = generateGiftPinCode();
  }
  persistDraftWithoutPin(draft);
  return draft;
}

export function saveMockGiftDraft(draft: MockGiftDraft): MockGiftDraft {
  persistDraftWithoutPin(draft);
  return draft;
}

export function quoteMockGift(draft: MockGiftDraft) {
  const amount = Math.max(0, Number.isFinite(draft.amount) ? draft.amount : 0);
  const giftAmount = Math.round(amount * 100) / 100;
  const serviceFee = Math.round(giftAmount * mockServiceFeeRate * 100) / 100;
  const deliveryCost = Math.round(giftAmount * mockDeliveryFeeRate * 100) / 100;
  const feesFromGift = draft.feePayer === "gift";

  return {
    giftAmount,
    serviceFee,
    deliveryCost,
    receiverNet:
      Math.round((giftAmount - (feesFromGift ? serviceFee + deliveryCost : 0)) * 100) / 100,
    senderTotal:
      Math.round((giftAmount + (feesFromGift ? 0 : serviceFee + deliveryCost)) * 100) / 100,
    feesFromGift,
  };
}

export function mockGiftExpiryMilliseconds(expiry: string) {
  if (expiry === "24 hours") return 24 * 60 * 60 * 1000;
  const days = Number.parseInt(expiry, 10);
  return (Number.isFinite(days) && days > 0 ? days : 3) * 24 * 60 * 60 * 1000;
}
