import { calcFee } from "./constants";
import {
  ClaimApiError,
  type ClaimQuote,
  type DemoScenario,
  type Gift,
  type PayoutDetails,
  type PayoutStatus,
} from "./types";
import { mockGiftExpiryMilliseconds, quoteMockGift, readMockGiftDraft } from "../mockGift";
import { mockGifts } from "../mockAppData";
import {
  getLiveClaimGift,
  getLiveClaimQuote,
  getLivePayoutStatus,
  GiftoApiError,
  initiateLiveClaimPayout,
  verifyLiveGiftPin,
} from "../giftoApi";

const payouts = new Map<string, PayoutStatus>();
const quotes = new Map<string, ClaimQuote>();

const demoEnabled = () => Boolean(import.meta.env?.DEV && import.meta.env?.VITE_DEMO === "true");

const scenario = (): DemoScenario => {
  if (typeof window === "undefined" || !demoEnabled()) return "default";
  return (new URLSearchParams(window.location.search).get("demo") as DemoScenario) || "default";
};

const wait = (minimum = 400, maximum = 1200) =>
  new Promise<void>((resolve) => {
    const slow = scenario() === "slow" ? 2.2 : 1;
    window.setTimeout(resolve, (minimum + Math.random() * (maximum - minimum)) * slow);
  });

const ensureOnline = () => {
  if (typeof navigator !== "undefined" && !navigator.onLine)
    throw new ClaimApiError("offline", "You appear to be offline.");
};

function isMockPayout(id: string) {
  if (!demoEnabled()) return false;
  const draft = readMockGiftDraft();
  return (
    mockGifts.some((gift) => gift.id === id) ||
    (draft.created && !draft.claimToken && draft.id === id)
  );
}

function mapLiveClaimError(error: unknown): ClaimApiError {
  if (error instanceof GiftoApiError) {
    const code = ["invalid", "pin", "expired", "claimed", "offline", "unavailable"].includes(
      error.code,
    )
      ? (error.code as ClaimApiError["code"])
      : error.status === 404
        ? "invalid"
        : error.status === 0
          ? "offline"
          : "unavailable";
    const missing = error.missing.length
      ? ` Missing configuration: ${error.missing.join(", ")}.`
      : "";
    return new ClaimApiError(code, `${error.message}${missing}`);
  }
  return new ClaimApiError(
    "unavailable",
    error instanceof Error ? error.message : "Could not load this gift.",
  );
}

function mapLivePayoutError(error: unknown): ClaimApiError {
  if (error instanceof GiftoApiError) {
    const missing = error.missing.length
      ? ` Missing configuration: ${error.missing.join(", ")}.`
      : "";
    const transient =
      error.status === 0 || error.status === 409 || error.status === 429 || error.status >= 500;
    return new ClaimApiError(transient ? "unavailable" : "payout", `${error.message}${missing}`);
  }
  return new ClaimApiError(
    "payout",
    error instanceof Error ? error.message : "The payout could not be completed.",
  );
}

async function getLiveGift(slug: string): Promise<Gift> {
  const gift = await getLiveClaimGift(slug);
  return { ...gift, id: slug, isLive: true };
}

export async function getGift(id: string): Promise<Gift> {
  ensureOnline();
  const demo = scenario();
  if (demo === "invalid") throw new ClaimApiError("invalid", "Gift not found.");
  const draft = readMockGiftDraft();
  if (draft.created && draft.claimToken === id) {
    try {
      return await getLiveGift(id);
    } catch (error) {
      throw mapLiveClaimError(error);
    }
  }
  if (!demoEnabled()) {
    try {
      return await getLiveGift(id);
    } catch (error) {
      throw mapLiveClaimError(error);
    }
  }
  const isCreatedDraft = draft.created && !draft.claimToken && id === draft.id;
  const mockGift = isCreatedDraft ? undefined : mockGifts.find((gift) => gift.id === id);
  if (!isCreatedDraft && !mockGift) {
    try {
      return await getLiveGift(id);
    } catch (error) {
      throw mapLiveClaimError(error);
    }
  }
  await wait();
  const pinProtected = isCreatedDraft ? draft.pinProtected : Boolean(mockGift?.pinProtected);
  const pinCode = isCreatedDraft ? draft.pinCode : mockGift?.pinCode;
  if (pinProtected && (!pinCode || !/^\d{4}$/.test(pinCode))) {
    throw new ClaimApiError(
      "invalid",
      "This gift PIN is unavailable. Ask the sender to resend the gift.",
    );
  }
  const createdAt = new Date(Date.now() - 1000 * 60 * 18).toISOString();
  const expiry = isCreatedDraft ? draft.expiry : mockGift?.expiry || draft.expiry;
  const expiresAt = new Date(
    Date.parse(createdAt) + mockGiftExpiryMilliseconds(expiry),
  ).toISOString();
  return {
    id,
    senderName: "Kweku",
    recipientName: isCreatedDraft ? draft.recipient : mockGift?.name || "Ama",
    message: isCreatedDraft
      ? draft.message
      : mockGift?.message || "For all the ways you show up. Enjoy something nice.",
    grossAmountGHS: isCreatedDraft ? draft.amount : mockGift?.amount || 400,
    status: demo === "claimed" ? "claimed" : demo === "expired" ? "expired" : "available",
    hasPin: pinProtected,
    expiresAt,
    createdAt,
    claimedAt: demo === "claimed" ? new Date(Date.now() - 1000 * 60 * 42).toISOString() : undefined,
    reference: isCreatedDraft || mockGift ? id : "GFT-8K2M",
  };
}

export async function verifyPin(id: string, pin: string): Promise<boolean> {
  ensureOnline();
  const draft = readMockGiftDraft();
  if (draft.created && draft.claimToken === id) {
    try {
      return await verifyLiveGiftPin(id, pin);
    } catch (error) {
      throw mapLiveClaimError(error);
    }
  }
  if (!demoEnabled()) {
    try {
      return await verifyLiveGiftPin(id, pin);
    } catch (error) {
      throw mapLiveClaimError(error);
    }
  }
  const mockGift = mockGifts.find((gift) => gift.id === id);
  if (!mockGift && !(draft.created && !draft.claimToken && id === draft.id)) {
    try {
      return await verifyLiveGiftPin(id, pin);
    } catch (error) {
      throw mapLiveClaimError(error);
    }
  }
  await wait(450, 750);
  if (draft.created && !draft.claimToken && id === draft.id) {
    if (!draft.pinProtected) return false;
    if (!/^\d{4}$/.test(draft.pinCode))
      throw new ClaimApiError(
        "pin",
        "The saved gift PIN is invalid. Ask the sender to resend the gift.",
      );
    return pin === draft.pinCode;
  }
  if (!mockGift?.pinProtected || !mockGift.pinCode) return false;
  return pin === mockGift.pinCode;
}

export async function getQuote(id: string): Promise<ClaimQuote> {
  ensureOnline();
  if (!isMockPayout(id)) {
    try {
      const liveQuote = await getLiveClaimQuote(id);
      return { ...liveQuote };
    } catch (error) {
      throw mapLivePayoutError(error);
    }
  }
  await wait(500, 900);
  const draft = readMockGiftDraft();
  const cacheKey = `${id}:${draft.amount}:${draft.feePayer}`;
  const current = quotes.get(cacheKey);
  if (current && current.expiresAt > Date.now()) return current;
  const mockQuote = quoteMockGift(draft);
  const breakdown = calcFee(mockQuote.giftAmount);
  const next = {
    gross: breakdown.gross,
    fee: breakdown.fee,
    deliveryCost: mockQuote.deliveryCost,
    net: mockQuote.receiverNet,
    feesDeductedFromGift: mockQuote.feesFromGift,
    expiresAt: Date.now() + 120_000,
  };
  quotes.set(cacheKey, next);
  return next;
}

export async function claimGift(id: string, payoutDetails: PayoutDetails): Promise<PayoutStatus> {
  ensureOnline();
  if (!isMockPayout(id)) {
    try {
      return await initiateLiveClaimPayout(id, {
        network: payoutDetails.network,
        phone: payoutDetails.phone,
        name: payoutDetails.fullName,
      });
    } catch (error) {
      throw mapLivePayoutError(error);
    }
  }
  await wait(650, 1100);
  if (scenario() === "payoutfail") {
    const failed = { state: "failed" as const };
    payouts.set(id, failed);
    return failed;
  }
  const processing = { state: "sending" as const };
  payouts.set(id, processing);
  return processing;
}

export async function getPayoutStatus(id: string): Promise<PayoutStatus> {
  ensureOnline();
  if (!isMockPayout(id)) {
    try {
      return await getLivePayoutStatus(id);
    } catch (error) {
      throw mapLivePayoutError(error);
    }
  }
  await wait(500, 850);
  const current = payouts.get(id);
  if (current?.state === "failed") return current;
  const paid = {
    state: "paid" as const,
    transactionReference: "MO-84920173-GH",
    paidAt: new Date().toISOString(),
  };
  payouts.set(id, paid);
  return paid;
}
