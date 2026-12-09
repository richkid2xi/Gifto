export type GiftStatus = "available" | "claimed" | "expired";
export type DemoScenario =
  | "default"
  | "claimed"
  | "expired"
  | "invalid"
  | "payoutfail"
  | "slow"
  | "kyc";
export type MomoNetwork = "mtn" | "telecel" | "at";

export interface Gift {
  id: string;
  isLive?: boolean;
  senderName: string;
  recipientName: string;
  message: string;
  grossAmountGHS: number;
  status: GiftStatus;
  hasPin: boolean;
  expiresAt: string;
  createdAt: string;
  claimedAt?: string;
  reference: string;
}

export interface FeeBreakdown {
  gross: number;
  fee: number;
  net: number;
}

export interface ClaimQuote extends FeeBreakdown {
  deliveryCost: number;
  feesDeductedFromGift: boolean;
  expiresAt: number;
}

export interface PayoutDetails {
  network: MomoNetwork;
  phone: string;
  accountName?: string;
  consented: boolean;
  fullName?: string;
  ghanaCard?: string;
}

export type PayoutState = "idle" | "securing" | "preparing" | "sending" | "paid" | "failed";

export interface FonbnkOrderSummary {
  orderId: string;
  status: string;
  depositCurrencyCode?: string;
  depositAmount?: number;
  payoutCurrencyCode?: string;
  payoutAmount?: number;
  expiresAt?: string;
  depositInstructions?: {
    recipientWalletAddress?: string;
    senderWalletAddress?: string;
    amountToSend?: number;
    instructionsText?: string;
  };
}

export interface PayoutStatus {
  state: PayoutState;
  transactionReference?: string;
  paidAt?: string;
  fonbnkOrder?: FonbnkOrderSummary;
}

export class ClaimApiError extends Error {
  code: "invalid" | "pin" | "expired" | "claimed" | "payout" | "offline" | "unavailable";
  constructor(code: ClaimApiError["code"], message: string) {
    super(message);
    this.code = code;
  }
}
