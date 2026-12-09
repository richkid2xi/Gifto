import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clock3,
  Copy,
  Gift,
  MessageCircle,
  ShieldCheck,
  X,
} from "../components/Icons";
import { claimGift, getGift, getPayoutStatus, getQuote, verifyPin } from "../lib/claim/api";
import { calcFee, FEE_RATE, feePercent } from "../lib/claim/constants";
import {
  ClaimApiError,
  type ClaimQuote,
  type DemoScenario,
  type Gift as GiftData,
  type MomoNetwork,
  type PayoutDetails,
  type PayoutStatus,
} from "../lib/claim/types";
import { copyToClipboard } from "../lib/clipboard";
import { saveLiveClaimFeedback } from "../lib/giftoApi";
import { quoteMockGift, readMockGiftDraft } from "../lib/mockGift";
import { getMockGiftFeedbackForGift, saveMockGiftFeedback } from "../lib/mockFeedback";
import { markMockGiftPaidOut } from "../lib/mockGiftStatus";
import "./claim.css";

const Confetti = lazy(() => import("./Confetti"));
const scenarios: DemoScenario[] = [
  "default",
  "claimed",
  "expired",
  "invalid",
  "payoutfail",
  "slow",
  "kyc",
];

type FlowState = {
  revealed?: boolean;
  pinVerified?: boolean;
  attempts?: number;
  lockUntil?: number;
  details?: PayoutDetails;
  confirmed?: boolean;
  processing?: boolean;
  done?: boolean;
  quote?: ClaimQuote;
  transactionReference?: string;
  paidAt?: string;
};

const money = (value: number) =>
  `GH¢${value.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const receiverAmount = (gift: GiftData) => {
  if (gift.isLive) return gift.grossAmountGHS;
  const draft = readMockGiftDraft();
  return gift.id === draft.id ? quoteMockGift(draft).receiverNet : calcFee(gift.grossAmountGHS).net;
};
const sessionKey = (id: string) => `gifto:claim:${id}`;
const readFlow = (id: string): FlowState => {
  try {
    return JSON.parse(sessionStorage.getItem(sessionKey(id)) || "{}");
  } catch {
    return {};
  }
};
const writeFlow = (id: string, state: FlowState) =>
  sessionStorage.setItem(sessionKey(id), JSON.stringify(state));
const maskPhone = (phone: string) => `${phone.slice(0, 3)} *** ${phone.slice(-4)}`;

function ClaimLogo() {
  return (
    <Link to="/" className="claim-logo">
      <span>
        <Gift />
      </span>
      Gifto
    </Link>
  );
}

function ActionButton({
  children,
  onClick,
  disabled,
  secondary = false,
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  secondary?: boolean;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      className={`claim-button ${secondary ? "secondary" : ""}`}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

function ClaimFooter({ onHelp }: { onHelp: () => void }) {
  return (
    <footer className="claim-footer">
      <div>
        <Link to="/terms" target="_blank" rel="noopener">
          Terms of Service
        </Link>
        <Link to="/privacy" target="_blank" rel="noopener">
          Privacy Policy
        </Link>
        <button onClick={onHelp}>Help</button>
      </div>
      <span>
        Powered by <strong>Gifto</strong>
      </span>
    </footer>
  );
}

function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="claim-sheet-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section className="claim-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <button onClick={onClose} aria-label="Close">
            <X />
          </button>
        </header>
        <div>{children}</div>
      </section>
    </div>
  );
}

function GiftCard({
  gift,
  collected = false,
  compact = false,
  animated = false,
}: {
  gift: GiftData;
  collected?: boolean;
  compact?: boolean;
  animated?: boolean;
}) {
  return (
    <article
      className={`receiver-gift-card ${compact ? "compact" : ""} ${animated ? "gift-lift" : ""}`}
    >
      <div className="gift-card-top">
        <span className="gift-avatar">{gift.senderName.slice(0, 2).toUpperCase()}</span>
        <span className="gift-reference">{gift.reference}</span>
      </div>
      <div className="gift-card-copy">
        <small>{collected ? "GIFT COLLECTED" : `FROM ${gift.senderName.toUpperCase()}`}</small>
        <h2>{money(gift.grossAmountGHS)}</h2>
        {!compact && <p>“{gift.message}”</p>}
      </div>
      <div className="gift-card-bottom">
        <span>{collected ? "Collected with Gifto" : `For ${gift.recipientName}`}</span>
        <span>
          {collected ? (
            <Check />
          ) : (
            `Claim by ${new Date(gift.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`
          )}
        </span>
      </div>
    </article>
  );
}

function AmountCount({ amount }: { amount: number }) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setValue(amount);
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / 850);
      setValue(amount * (1 - Math.pow(1 - progress, 3)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [amount]);
  return <>{money(value)}</>;
}

function LoadingGift() {
  return (
    <div className="claim-state-card claim-skeleton" aria-label="Loading gift">
      <i />
      <i />
      <i />
      <i />
    </div>
  );
}

function StateMessage({
  kind,
  claimedAt,
}: {
  kind: "claimed" | "expired" | "invalid";
  claimedAt?: string;
}) {
  const content = {
    claimed: [
      "This gift has already been collected",
      claimedAt
        ? `It was collected on ${new Date(claimedAt).toLocaleString("en-GH", { dateStyle: "medium", timeStyle: "short" })}.`
        : "The gift link can only be used once.",
    ],
    expired: ["This gift has expired", "Ask the sender about reclaiming the locked funds."],
    invalid: ["We can't find this gift", "Check the link or ask the sender to send it again."],
  }[kind];
  return (
    <section className="claim-state-card">
      <div className="state-illustration">
        {kind === "claimed" ? <Check /> : kind === "expired" ? <Clock3 /> : <Gift />}
      </div>
      <h1>{content[0]}</h1>
      <p>{content[1]}</p>
      {kind === "invalid" && (
        <ActionButton onClick={() => window.location.reload()}>Try the link again</ActionButton>
      )}
    </section>
  );
}

function PinGate({
  gift,
  flow,
  update,
  onVerified,
}: {
  gift: GiftData;
  flow: FlowState;
  update: (patch: Partial<FlowState>) => void;
  onVerified: () => void;
}) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const [shake, setShake] = useState(false);
  const [remainingLock, setRemainingLock] = useState(
    Math.max(0, Math.ceil(((flow.lockUntil || 0) - Date.now()) / 1000)),
  );
  const attempts = flow.attempts || 0;
  useEffect(() => {
    if (!flow.lockUntil) return;
    const timer = window.setInterval(
      () => setRemainingLock(Math.max(0, Math.ceil((flow.lockUntil! - Date.now()) / 1000))),
      1000,
    );
    return () => clearInterval(timer);
  }, [flow.lockUntil]);
  const submit = async (candidate = pin) => {
    if (candidate.length !== 4 || checking || remainingLock > 0) return;
    setChecking(true);
    setError("");
    let valid: boolean;
    try {
      valid = await verifyPin(gift.id, candidate);
    } catch (error) {
      setChecking(false);
      setError(error instanceof Error ? error.message : "Could not verify the PIN. Try again.");
      return;
    }
    setChecking(false);
    if (valid) {
      update({ pinVerified: true, attempts: 0, lockUntil: 0 });
      onVerified();
      return;
    }
    const nextAttempts = attempts + 1;
    const lockUntil = nextAttempts >= 5 ? Date.now() + 30_000 : 0;
    update({ attempts: nextAttempts >= 5 ? 0 : nextAttempts, lockUntil });
    setRemainingLock(lockUntil ? 30 : 0);
    setError(
      lockUntil
        ? "Too many tries. Try again in 30 seconds."
        : `That PIN is not right. ${5 - nextAttempts} tries left.`,
    );
    setPin("");
    setShake(true);
    window.setTimeout(() => setShake(false), 400);
  };
  const change = (value: string) => {
    const next = value.replace(/\D/g, "").slice(0, 4);
    setPin(next);
    if (next.length === 4) window.setTimeout(() => submit(next), 80);
  };
  return (
    <section className="claim-state-card pin-card">
      <div className="state-illustration">
        <ShieldCheck />
      </div>
      <h1>Enter the gift PIN</h1>
      <p>
        {gift.senderName} protected this gift with a PIN. Ask {gift.senderName} for it if you don't
        have it.
      </p>
      <label className="otp-label">
        <span>4-digit PIN</span>
        <input
          className={shake ? "shake" : ""}
          value={pin}
          onChange={(event) => change(event.target.value)}
          onPaste={(event) => {
            event.preventDefault();
            change(event.clipboardData.getData("text"));
          }}
          inputMode="numeric"
          autoComplete="one-time-code"
          aria-describedby="pin-error"
          disabled={remainingLock > 0}
          autoFocus
        />
      </label>
      <div id="pin-error" className="claim-error" aria-live="assertive">
        {remainingLock > 0 ? `Try again in ${remainingLock}s` : error}
      </div>
      <ActionButton
        onClick={() => submit()}
        disabled={pin.length !== 4 || checking || remainingLock > 0}
      >
        {checking ? "Checking…" : "Open gift"}
      </ActionButton>
    </section>
  );
}

function OpenGift({
  gift,
  flow,
  update,
  navigate,
}: {
  gift: GiftData;
  flow: FlowState;
  update: (patch: Partial<FlowState>) => void;
  navigate: (path: string) => void;
}) {
  const [started, setStarted] = useState(Boolean(flow.revealed));
  const [showPin, setShowPin] = useState(false);
  const [help, setHelp] = useState(false);
  const reveal = () => {
    update({ revealed: true });
    setStarted(true);
  };
  if (showPin && !flow.pinVerified)
    return <PinGate gift={gift} flow={flow} update={update} onVerified={reveal} />;
  if (!started)
    return (
      <section className="claim-state-card unopened-card">
        <div className="gift-box-visual">
          <Gift />
          <i />
        </div>
        <span className="claim-kicker">A GIFT FOR YOU</span>
        <h1>{gift.senderName} sent you a gift</h1>
        <p>Open it to see what they sent.</p>
        <ActionButton
          onClick={() => (gift.hasPin && !flow.pinVerified ? setShowPin(true) : reveal())}
        >
          Open gift <ArrowRight />
        </ActionButton>
      </section>
    );
  return (
    <section className="gift-reveal">
      {!window.matchMedia("(prefers-reduced-motion: reduce)").matches && (
        <Suspense fallback={null}>
          <Confetti />
        </Suspense>
      )}
      <GiftCard gift={gift} animated />
      <div className="revealed-amount">
        <span>YOUR GIFT</span>
        <h1>
          <AmountCount amount={receiverAmount(gift)} />
        </h1>
        <p>{gift.isLive ? "Locked on Solana Devnet" : "Ready to send to your MoMo"}</p>
      </div>
      <ActionButton onClick={() => navigate(`/claim/${gift.id}/receive${window.location.search}`)}>
        Receive money <ArrowRight />
      </ActionButton>
      <button className="plain-link" onClick={() => setHelp(true)}>
        How does this work?
      </button>
      {help && (
        <Sheet title="How Gifto works" onClose={() => setHelp(false)}>
          <div className="explainer-list">
            <div>
              <span>1</span>
              <p>
                <strong>Choose your MoMo</strong>Your network and number tell us where to send the
                gift.
              </p>
            </div>
            <div>
              <span>2</span>
              <p>
                <strong>Check the amount</strong>You see the fee and final cedi amount before
                continuing.
              </p>
            </div>
            <div>
              <span>3</span>
              <p>
                <strong>Receive your money</strong>We send it to the confirmed MoMo number.
              </p>
            </div>
          </div>
        </Sheet>
      )}
    </section>
  );
}

const networkDetails: Record<MomoNetwork, { label: string; color: string }> = {
  mtn: { label: "MTN MoMo", color: "#ffcb05" },
  telecel: { label: "Telecel Cash", color: "#e30613" },
  at: { label: "AT Money", color: "#00a5df" },
};
const detectNetwork = (phone: string): MomoNetwork | null => {
  const prefix = phone.slice(0, 3);
  if (["024", "025", "053", "054", "055", "059"].includes(prefix)) return "mtn";
  if (["020", "050"].includes(prefix)) return "telecel";
  if (["026", "027", "056", "057"].includes(prefix)) return "at";
  return null;
};
const normalizePhone = (value: string) => {
  let digits = value.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("233") && digits.length <= 12) digits = `0${digits.slice(3)}`;
  else if (!digits.startsWith("0") && digits.length <= 9) digits = `0${digits}`;
  return digits.slice(0, 10);
};
const displayPhone = (value: string) =>
  value.length > 6
    ? `${value.slice(0, 3)} ${value.slice(3, 6)} ${value.slice(6)}`
    : value.length > 3
      ? `${value.slice(0, 3)} ${value.slice(3)}`
      : value;
const formatPhoneEntry = (value: string) => {
  const hasPlus = value.trim().startsWith("+");
  const digits = value.replace(/\D/g, "").slice(0, hasPlus ? 12 : 10);
  if (hasPlus) {
    if (digits.length <= 3) return `+${digits}`;
    return `+${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`.trim();
  }
  return displayPhone(digits);
};

function ClaimStepper({ current }: { current: 1 | 2 }) {
  return (
    <div className="claim-stepper" aria-label={`Step ${current} of 2`}>
      <span>Step {current} of 2</span>
      <div>
        <i className="active" />
        <i className={current === 2 ? "active" : ""} />
      </div>
    </div>
  );
}

function CompactGift({ gift }: { gift: GiftData }) {
  return (
    <div className="compact-gift">
      <span>
        <Gift />
      </span>
      <div>
        <small>GIFT FROM {gift.senderName.toUpperCase()}</small>
        <strong>{money(gift.grossAmountGHS)}</strong>
      </div>
    </div>
  );
}

function ReceiveDetails({
  gift,
  flow,
  update,
  demo,
  navigate,
}: {
  gift: GiftData;
  flow: FlowState;
  update: (patch: Partial<FlowState>) => void;
  demo: DemoScenario;
  navigate: (path: string) => void;
}) {
  const [phone, setPhone] = useState(flow.details?.phone || "");
  const [confirmPhone, setConfirmPhone] = useState(flow.details?.phone || "");
  const [network, setNetwork] = useState<MomoNetwork>(flow.details?.network || "mtn");
  const [manuallySelected, setManuallySelected] = useState(false);
  const [kycStep, setKycStep] = useState(false);
  const [fullName, setFullName] = useState("");
  const [ghanaCard, setGhanaCard] = useState("");
  const normalized = normalizePhone(phone);
  const normalizedConfirm = normalizePhone(confirmPhone);
  const detected = normalized.length === 10 ? detectNetwork(normalized) : null;
  const validPhone = normalized.length === 10 && Boolean(detected);
  const numbersMatch = validPhone && normalized === normalizedConfirm;
  const mismatch = manuallySelected && detected && detected !== network;
  useEffect(() => {
    if (detected && !manuallySelected) setNetwork(detected);
  }, [detected, manuallySelected]);
  const details: PayoutDetails | null =
    numbersMatch && !mismatch
      ? {
          network,
          phone: normalized,
          consented: false,
          fullName: fullName || undefined,
          ghanaCard: ghanaCard || undefined,
        }
      : null;
  const continueFlow = () => {
    if (!details) return;
    if (demo === "kyc" && !kycStep) {
      setKycStep(true);
      return;
    }
    update({ details });
    navigate(`/claim/${gift.id}/confirm${window.location.search}`);
  };
  const cardValid = /^GHA-\d{9}-\d$/i.test(ghanaCard);
  if (kycStep)
    return (
      <section className="claim-form-card">
        <CompactGift gift={gift} />
        <ClaimStepper current={1} />
        <div className="form-heading">
          <span>ONE QUICK CHECK</span>
          <h1>Quick verification</h1>
          <p>This helps us keep your payment safe and meet local requirements.</p>
        </div>
        <label className="receiver-field">
          <span>Full legal name</span>
          <input
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            autoComplete="name"
          />
        </label>
        <label className="receiver-field">
          <span>Ghana Card number</span>
          <input
            value={ghanaCard}
            onChange={(event) => setGhanaCard(event.target.value.toUpperCase().slice(0, 15))}
            placeholder="GHA-123456789-0"
          />
        </label>
        <p className="privacy-note">
          <ShieldCheck />
          Used for this verification only. Read our{" "}
          <Link to="/privacy" target="_blank" rel="noopener">
            Privacy Policy
          </Link>
          .
        </p>
        <div className="claim-actions">
          <ActionButton secondary onClick={() => setKycStep(false)}>
            Back
          </ActionButton>
          <ActionButton onClick={continueFlow} disabled={!fullName.trim() || !cardValid}>
            Continue <ArrowRight />
          </ActionButton>
        </div>
      </section>
    );
  return (
    <section className="claim-form-card">
      <CompactGift gift={gift} />
      <ClaimStepper current={1} />
      <div className="form-heading">
        <span>YOUR MOMO DETAILS</span>
        <h1>Where should we send it?</h1>
        <p>Choose your network and confirm the number carefully.</p>
      </div>
      <label className="receiver-field">
        <span>Mobile money network</span>
        <select
          value={network}
          onChange={(event) => {
            setNetwork(event.target.value as MomoNetwork);
            setManuallySelected(true);
          }}
        >
          {(Object.keys(networkDetails) as MomoNetwork[]).map((key) => (
            <option key={key} value={key}>
              {networkDetails[key].label}
            </option>
          ))}
        </select>
      </label>
      <label className="receiver-field">
        <span>MoMo number</span>
        <input
          value={formatPhoneEntry(phone)}
          onChange={(event) => setPhone(event.target.value)}
          inputMode="tel"
          autoComplete="tel"
          placeholder="024 123 4567"
        />
        <small>
          {phone && !validPhone
            ? "Enter a valid 10-digit Ghana number."
            : "We accept 0241234567, +233241234567 or 241234567."}
        </small>
      </label>
      <label className="receiver-field">
        <span>Confirm number</span>
        <input
          value={formatPhoneEntry(confirmPhone)}
          onChange={(event) => setConfirmPhone(event.target.value)}
          inputMode="tel"
          placeholder="Enter the number again"
        />
        <small className={confirmPhone && !numbersMatch ? "field-error" : ""}>
          {confirmPhone && !numbersMatch
            ? "The numbers do not match."
            : "This helps prevent sending to the wrong person."}
        </small>
      </label>
      {mismatch && (
        <div className="inline-warning" aria-live="polite">
          This number usually belongs to {networkDetails[detected!].label}. Check your selection.
        </div>
      )}
      <div className="inline-warning" role="note">
        We can’t confirm the recipient’s name for this MoMo number yet. Double-check the number and
        selected network with the recipient.
      </div>
      <div className="claim-actions">
        <ActionButton
          secondary
          onClick={() => navigate(`/claim/${gift.id}${window.location.search}`)}
        >
          Back
        </ActionButton>
        <ActionButton onClick={continueFlow} disabled={!details}>
          Continue <ArrowRight />
        </ActionButton>
      </div>
    </section>
  );
}

function ConfirmClaim({
  gift,
  flow,
  update,
  navigate,
}: {
  gift: GiftData;
  flow: FlowState;
  update: (patch: Partial<FlowState>) => void;
  navigate: (path: string, options?: { replace?: boolean }) => void;
}) {
  const [quote, setQuote] = useState<ClaimQuote | null>(null);
  const [seconds, setSeconds] = useState(120);
  const [consent, setConsent] = useState(false);
  const [feeInfo, setFeeInfo] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const refresh = async () => {
    setQuote(null);
    setQuoteError("");
    try {
      const next = await getQuote(gift.id);
      setQuote(next);
      setSeconds(Math.max(0, Math.ceil((next.expiresAt - Date.now()) / 1000)));
    } catch (error) {
      setQuoteError(error instanceof Error ? error.message : "Could not load a payout quote.");
    }
  };
  useEffect(() => {
    refresh();
  }, []);
  useEffect(() => {
    if (!quote || seconds <= 0) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setSeconds((value) => Math.max(0, value - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [quote, seconds]);
  const submit = async () => {
    if (!consent || submitting || !flow.details) return;
    if (seconds <= 0) {
      await refresh();
      return;
    }
    setSubmitting(true);
    try {
      const currentQuote = await getQuote(gift.id);
      if (currentQuote.expiresAt <= Date.now()) {
        await refresh();
        setSubmitting(false);
        return;
      }
      update({
        details: { ...flow.details, consented: true },
        quote: currentQuote,
        confirmed: true,
        processing: true,
      });
      navigate(`/claim/${gift.id}/processing${window.location.search}`, { replace: true });
    } catch (error) {
      setSubmitting(false);
      setQuoteError(error instanceof Error ? error.message : "Could not confirm the payout quote.");
    }
  };
  if (!flow.details) return <LoadingGift />;
  if (!quote)
    return (
      <section className="claim-form-card">
        <CompactGift gift={gift} />
        <p className="inline-warning" role="alert">
          {quoteError || "Loading your payout quote…"}
        </p>
        <ActionButton onClick={refresh}>Try again</ActionButton>
      </section>
    );
  const mins = Math.floor(seconds / 60);
  const secs = String(seconds % 60).padStart(2, "0");
  return (
    <section className="claim-form-card">
      <CompactGift gift={gift} />
      <ClaimStepper current={2} />
      <div className="form-heading">
        <span>FINAL CHECK</span>
        <h1>Review your payment</h1>
        <p>Check the amount and where it is going.</p>
      </div>
      <div className="recipient-summary">
        <span className="recipient-check-mark">
          <ShieldCheck />
        </span>
        <div>
          <small>RECIPIENT DETAILS</small>
          <strong>{flow.details.accountName || "Name not verified"}</strong>
          <p>
            {networkDetails[flow.details.network].label} · {maskPhone(flow.details.phone)}
          </p>
        </div>
        <button onClick={() => navigate(`/claim/${gift.id}/receive${window.location.search}`)}>
          Edit
        </button>
      </div>
      {!flow.details.accountName && (
        <div className="inline-warning" role="note">
          Please double-check the recipient’s MoMo number and network before confirming.
        </div>
      )}
      <div className="claim-breakdown">
        <span>
          <label>
            Gifto fee ({feePercent()}) {quote.feesDeductedFromGift ? "" : "· paid by sender"}{" "}
            <button aria-label="About this fee" onClick={() => setFeeInfo(true)}>
              i
            </button>
          </label>
          <strong>
            {quote.feesDeductedFromGift ? "− " : ""}
            {money(quote.fee)}
          </strong>
        </span>
        <span>
          <label>Delivery {quote.feesDeductedFromGift ? "" : "· paid by sender"}</label>
          <strong>
            {quote.feesDeductedFromGift ? "− " : ""}
            {money(quote.deliveryCost)}
          </strong>
        </span>
        <span className="claim-net">
          <label>You receive</label>
          <strong>{money(quote.net)}</strong>
        </span>
      </div>
      <div className="coingecko-attribution">
        <a
          href="https://www.coingecko.com/en/api?utm_source=gifto&utm_medium=referral"
          target="_blank"
          rel="noopener noreferrer"
        >
          FX rate & GHS quote provided by CoinGecko
        </a>
      </div>
      {seconds > 0 ? (
        <div className="rate-chip" aria-live="polite">
          <Clock3 />
          Amount locked for{" "}
          <strong>
            {mins}:{secs}
          </strong>
        </div>
      ) : (
        <button className="refresh-quote" onClick={refresh}>
          <Clock3 />
          Amount expired · Refresh amount
        </button>
      )}
      <label className="consent-row">
        <input
          type="checkbox"
          checked={consent}
          onChange={(event) => setConsent(event.target.checked)}
        />
        <span>
          I agree to the{" "}
          <Link to="/terms" target="_blank" rel="noopener">
            Terms of Service
          </Link>{" "}
          and{" "}
          <Link to="/privacy" target="_blank" rel="noopener">
            Privacy Policy
          </Link>
          .
        </span>
      </label>
      <ActionButton onClick={submit} disabled={!consent || submitting || seconds <= 0}>
        {submitting ? "Checking amount…" : `Receive ${money(quote.net)}`}
      </ActionButton>
      {feeInfo && (
        <Sheet title="About the Gifto fee" onClose={() => setFeeInfo(false)}>
          <div className="fee-sheet">
            <strong>{feePercent()} of the gift</strong>
            <p>
              This fee covers moving your money and paying it out to MoMo. See our{" "}
              <Link to="/fees" target="_blank" rel="noopener">
                fees
              </Link>{" "}
              and{" "}
              <Link to="/terms" target="_blank" rel="noopener">
                Terms of Service
              </Link>
              .
            </p>
          </div>
        </Sheet>
      )}
    </section>
  );
}

function ProcessingClaim({
  gift,
  flow,
  update,
  demo,
  navigate,
}: {
  gift: GiftData;
  flow: FlowState;
  update: (patch: Partial<FlowState>) => void;
  demo: DemoScenario;
  navigate: (path: string, options?: { replace?: boolean }) => void;
}) {
  const [step, setStep] = useState(0);
  const [failed, setFailed] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [latestStatus, setLatestStatus] = useState<PayoutStatus | null>(null);
  const [failureMessage, setFailureMessage] = useState("");
  const [retries, setRetries] = useState(0);
  const [running, setRunning] = useState(false);

  const finishWithStatus = (result: PayoutStatus, startedAt: number) => {
    if (result.state === "paid") {
      if (!gift.isLive) {
        try {
          markMockGiftPaidOut(gift.id, Date.now() - startedAt);
        } catch (error) {
          window.dispatchEvent(
            new CustomEvent("gifto:toast", {
              detail: {
                message: "Gift paid, but dashboard status could not be saved",
                detail: error instanceof Error ? error.message : "Refresh and check your gifts.",
                kind: "error",
              },
            }),
          );
        }
      }
      update({
        processing: false,
        done: true,
        transactionReference: result.transactionReference,
        paidAt: result.paidAt,
      });
      navigate(`/claim/${gift.id}/done${window.location.search}`, { replace: true });
      return;
    }
    if (result.state === "failed") {
      setFailureMessage("Your money is safe. You can retry the transfer or change the MoMo number.");
      setFailed(true);
    } else {
      setTimedOut(true);
    }
    setRunning(false);
  };

  const pollUntilSettled = async (initial: PayoutStatus) => {
    let result = initial;
    setLatestStatus(result);
    let consecutiveErrors = 0;
    for (
      let attempt = 0;
      attempt < 45 && result.state !== "paid" && result.state !== "failed";
      attempt += 1
    ) {
      setStep(2);
      await new Promise((resolve) => window.setTimeout(resolve, 2_000));
      try {
        result = await getPayoutStatus(gift.id);
        setLatestStatus(result);
        consecutiveErrors = 0;
      } catch {
        consecutiveErrors += 1;
        if (consecutiveErrors >= 5) break;
      }
    }
    return result;
  };

  const run = async () => {
    if (!flow.details || running) return;
    const startedAt = Date.now();
    setRunning(true);
    setFailed(false);
    setTimedOut(false);
    setStep(0);
    setFailureMessage("");
    setLatestStatus(null);
    try {
      if (!gift.isLive) {
        for (let index = 0; index < 3; index += 1) {
          setStep(index);
          await new Promise((resolve) =>
            window.setTimeout(resolve, demo === "slow" ? 2300 : 1200 + index * 180),
          );
        }
      }
      let started: PayoutStatus;
      try {
        started = await claimGift(gift.id, flow.details);
      } catch (startError) {
        let recovered: PayoutStatus | null = null;
        try {
          const status = await getPayoutStatus(gift.id);
          if (
            status.state === "paid" ||
            status.state === "sending" ||
            status.state === "failed"
          ) {
            recovered = status;
          }
        } catch {
          recovered = null;
        }
        if (!recovered) throw startError;
        started = recovered;
      }
      setLatestStatus(started);
      if (started.state === "failed") {
        setFailureMessage("Your money is safe. You can try again or check the MoMo number.");
        setFailed(true);
        setRunning(false);
        return;
      }
      const result = await pollUntilSettled(started);
      finishWithStatus(result, startedAt);
    } catch (error) {
      setRunning(false);
      if (error instanceof ClaimApiError && error.code === "payout") {
        setFailureMessage(error.message);
        setFailed(true);
      } else {
        setTimedOut(true);
      }
    }
  };

  const resumePolling = async () => {
    if (running) return;
    setRunning(true);
    setTimedOut(false);
    try {
      const result = await pollUntilSettled(latestStatus ?? { state: "sending" });
      finishWithStatus(result, Date.now());
    } catch {
      setTimedOut(true);
      setRunning(false);
    }
  };
  useEffect(() => {
    run();
  }, []);
  useEffect(() => {
    const blockBack = () => history.go(1);
    history.pushState(null, "", location.href);
    window.addEventListener("popstate", blockBack);
    return () => window.removeEventListener("popstate", blockBack);
  }, []);
  if (!flow.details)
    return (
      <section className="claim-state-card">
        <h1>Payout details are missing</h1>
        <p>Enter your MoMo details to continue.</p>
        <ActionButton
          onClick={() => navigate(`/claim/${gift.id}/receive${window.location.search}`)}
        >
          Add MoMo details
        </ActionButton>
      </section>
    );
  if (timedOut)
    return (
      <section className="claim-state-card">
        <div className="state-illustration">
          <Clock3 />
        </div>
        <h1>Still sending your money</h1>
        <p>
          The payout is still processing and has not failed. Checking again will not create a
          duplicate transfer.
        </p>
        {latestStatus?.transactionReference ? (
          <p className="gift-reference">Reference {latestStatus.transactionReference}</p>
        ) : null}
        {latestStatus?.fonbnkOrder?.status === "deposit_awaiting" ? (
          <p>Waiting for the USDC deposit to be confirmed before the MoMo payout is released.</p>
        ) : null}
        <div className="failure-actions">
          <ActionButton onClick={resumePolling} disabled={running}>
            Check again
          </ActionButton>
          <ActionButton
            secondary
            onClick={() => navigate(`/claim/${gift.id}/receive${window.location.search}`)}
          >
            Change MoMo number
          </ActionButton>
        </div>
      </section>
    );
  if (failed)
    return (
      <section className="claim-state-card payout-failed">
        <div className="state-illustration">
          <ShieldCheck />
        </div>
        <h1>We couldn't send to MoMo</h1>
        <p>{failureMessage}</p>
        <div className="failure-actions">
          <ActionButton
            onClick={() => {
              const next = retries + 1;
              setRetries(next);
              if (next <= 3) run();
            }}
            disabled={retries >= 3}
          >
            Retry {retries ? `(${3 - retries} left)` : ""}
          </ActionButton>
          <ActionButton
            secondary
            onClick={() => navigate(`/claim/${gift.id}/receive${window.location.search}`)}
          >
            Change MoMo number
          </ActionButton>
          <a href="mailto:support@gifto.app?subject=Gift payout help">Contact support</a>
        </div>
        {retries >= 3 && (
          <div className="inline-warning">
            Please contact support with reference {gift.reference}. Your gift remains safe.
          </div>
        )}
      </section>
    );
  const labels = ["Securing your gift", "Preparing your money", "Sending to MoMo"];
  return (
    <section className="processing-screen">
      <div className="calm-progress">
        <Gift />
        <i />
      </div>
      <span className="claim-kicker">PLEASE KEEP THIS PAGE OPEN</span>
      <h1>Sending your money</h1>
      <p>We’re waiting for Solana settlement and off-ramp confirmation to complete the payout.</p>
      {latestStatus?.fonbnkOrder?.status === "deposit_awaiting" ? (
        <p className="gift-reference">
          Off-ramp order {latestStatus.fonbnkOrder.orderId} is waiting for its USDC deposit.
        </p>
      ) : null}
      <div className="processing-steps" aria-live="polite">
        {labels.map((label, index) => (
          <div className={index < step ? "done" : index === step ? "active" : ""} key={label}>
            <span>{index < step ? <Check /> : index + 1}</span>
            <strong>{label}</strong>
            <small>{index < step ? "Done" : index === step ? "In progress" : "Waiting"}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

function DoneClaim({ gift, flow }: { gift: GiftData; flow: FlowState }) {
  const fallbackQuote = flow.quote ?? {
    ...calcFee(gift.grossAmountGHS),
    deliveryCost: 0,
    feesDeductedFromGift: false,
    expiresAt: 0,
  };
  const quote = gift.isLive
    ? {
        ...fallbackQuote,
        net: Math.round(fallbackQuote.net),
        fee: Math.round((fallbackQuote.gross - Math.round(fallbackQuote.net)) * 100) / 100,
      }
    : fallbackQuote;
  const [thanks, setThanks] = useState("");
  const [reaction, setReaction] = useState("");
  const [rating, setRating] = useState(0);
  const [thanksDismissed, setThanksDismissed] = useState(false);
  const [feedbackSaving, setFeedbackSaving] = useState(false);
  const [feedbackError, setFeedbackError] = useState("");
  const persistFeedback = async (changes: {
    message?: string;
    reaction?: string;
    rating?: number;
  }) => {
    setFeedbackSaving(true);
    try {
      if (gift.isLive) {
        await saveLiveClaimFeedback(gift.id, changes);
      } else {
        const previous = getMockGiftFeedbackForGift(gift.id);
        saveMockGiftFeedback({
          giftId: gift.id,
          senderName: gift.senderName,
          recipientName: gift.recipientName,
          message: previous?.message,
          reaction: previous?.reaction,
          rating: previous?.rating,
          updatedAt: new Date().toISOString(),
          ...changes,
        });
      }
      setFeedbackError("");
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not save your feedback.";
      setFeedbackError(message);
      window.dispatchEvent(
        new CustomEvent("gifto:toast", {
          detail: { message: "Feedback not saved", detail: message, kind: "error" },
        }),
      );
      return false;
    } finally {
      setFeedbackSaving(false);
    }
  };
  const sent = async () => {
    const saved = await persistFeedback({
      message: thanks.trim() || undefined,
      reaction: reaction || undefined,
    });
    if (!saved) return;
    setThanksDismissed(true);
    window.dispatchEvent(
      new CustomEvent("gifto:toast", {
        detail: {
          message: `Thanks sent to ${gift.senderName}`,
          detail: "Your note made it through.",
          kind: "success",
        },
      }),
    );
  };
  useEffect(() => {
    const timer = window.setTimeout(() => sessionStorage.removeItem(sessionKey(gift.id)), 500);
    return () => clearTimeout(timer);
  }, [gift.id]);
  const share = async () => {
    const receipt = `Gifto receipt ${gift.reference} · ${money(quote.net)} was sent to ${gift.recipientName}.`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Gifto receipt", text: receipt });
      } else {
        await copyToClipboard(receipt);
        window.dispatchEvent(
          new CustomEvent("gifto:toast", {
            detail: { message: "Receipt details copied", detail: "", kind: "success" },
          }),
        );
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      window.dispatchEvent(
        new CustomEvent("gifto:toast", {
          detail: {
            message: "Could not share receipt",
            detail:
              error instanceof Error ? error.message : "Try again or copy the receipt manually.",
            kind: "error",
          },
        }),
      );
    }
  };
  return (
    <section className="done-experience">
      <div className="done-hero">
        <span className="success-check">
          <Check />
        </span>
        <span className="claim-kicker">PAYMENT SENT</span>
        <h1>{money(quote.net)} is on its way to your MoMo</h1>
        <p>Sent to {flow.details ? maskPhone(flow.details.phone) : "your confirmed number"}</p>
      </div>
      <article className="receiver-receipt" id="claim-receipt">
        <header>
          <ClaimLogo />
          <span className="paid-chip">
            <Check />
            Sent
          </span>
        </header>
        <div className="receipt-title">
          <small>AMOUNT RECEIVED</small>
          <strong>{money(quote.net)}</strong>
        </div>
        <div className="receipt-details">
          <span>
            <label>Gift reference</label>
            <strong>{gift.reference}</strong>
          </span>
          <span>
            <label>From</label>
            <strong>{gift.senderName}</strong>
          </span>
          <span>
            <label>To</label>
            <strong>{gift.recipientName}</strong>
          </span>
          <span>
            <label>Network</label>
            <strong>
              {flow.details ? networkDetails[flow.details.network].label : "Not available"}
            </strong>
          </span>
          <span>
            <label>Number</label>
            <strong>{flow.details ? maskPhone(flow.details.phone) : "Not available"}</strong>
          </span>
          <span>
            <label>Gift amount</label>
            <strong>{money(quote.gross)}</strong>
          </span>
          <span>
            <label>
              Gifto fee ({feePercent()}) {quote.feesDeductedFromGift ? "" : "· paid by sender"}
            </label>
            <strong>
              {quote.feesDeductedFromGift ? "− " : ""}
              {money(quote.fee)}
            </strong>
          </span>
          <span>
            <label>Delivery {quote.feesDeductedFromGift ? "" : "· paid by sender"}</label>
            <strong>
              {quote.feesDeductedFromGift ? "− " : ""}
              {money(quote.deliveryCost)}
            </strong>
          </span>
          <span>
            <label>Date</label>
            <strong>
              {new Date(flow.paidAt || Date.now()).toLocaleString("en-GH", {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </strong>
          </span>
          <span>
            <label>Transaction reference</label>
            <strong>{flow.transactionReference || "Not available"}</strong>
          </span>
        </div>
        <div className="receipt-actions">
          <ActionButton secondary onClick={() => window.print()}>
            Save receipt
          </ActionButton>
          <ActionButton secondary onClick={share}>
            Share
          </ActionButton>
        </div>
        <div className="coingecko-attribution">
          <a
            href="https://www.coingecko.com/en/api?utm_source=gifto&utm_medium=referral"
            target="_blank"
            rel="noopener noreferrer"
          >
            FX rate & GHS quote provided by CoinGecko
          </a>
        </div>
      </article>
      <GiftCard gift={gift} collected compact />
      {!thanksDismissed && (
        <section className="thanks-card">
          <span className="claim-kicker">THANK {gift.senderName.toUpperCase()}</span>
          <h2>Send a quick thank-you</h2>
          <div className="reaction-row">
            {["❤️", "🎉", "🙏", "😊"].map((item) => (
              <button
                className={reaction === item ? "active" : ""}
                onClick={() => setReaction(item)}
                key={item}
                disabled={feedbackSaving}
              >
                {item}
              </button>
            ))}
          </div>
          <label>
            <span>
              Message <small>{thanks.length}/140</small>
            </span>
            <textarea
              value={thanks}
              maxLength={140}
              onChange={(event) => setThanks(event.target.value)}
              placeholder={`Thank you, ${gift.senderName}!`}
            />
          </label>
          {feedbackError && (
            <p className="inline-warning" role="alert">
              {feedbackError}
            </p>
          )}
          <div>
            <button className="plain-link" onClick={() => setThanksDismissed(true)}>
              Skip
            </button>
            <ActionButton onClick={sent} disabled={(!reaction && !thanks.trim()) || feedbackSaving}>
              {feedbackSaving ? "Sending…" : "Send thanks"}
            </ActionButton>
          </div>
        </section>
      )}
      <section className="next-grid">
        <Link to="/">
          <Gift />
          <strong>Send a gift of your own</strong>
          <span>Make someone’s day with Gifto.</span>
          <b>
            Get started <ArrowRight />
          </b>
        </Link>
        <a href="mailto:support@gifto.app?subject=MoMo payment help">
          <MessageCircle />
          <strong>Need help?</strong>
          <span>Contact support if the payout does not appear in your MoMo wallet.</span>
          <b>
            Contact support <ArrowRight />
          </b>
        </a>
        <div>
          <strong>Rate your experience</strong>
          <span>How did Gifto feel today?</span>
          <div className="star-rating" aria-label="Rate your experience">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                onClick={async () => {
                  setRating(star);
                  const saved = await persistFeedback({ rating: star });
                  if (saved)
                    window.dispatchEvent(
                      new CustomEvent("gifto:toast", {
                        detail: {
                          message: "Rating saved",
                          detail: "Thank you for helping us improve.",
                          kind: "success",
                        },
                      }),
                    );
                }}
                className={star <= rating ? "active" : ""}
                key={star}
                aria-label={`${star} stars`}
                disabled={feedbackSaving}
              >
                ★
              </button>
            ))}
          </div>
        </div>
      </section>
      <p className="honesty-note">
        Off-ramp confirmed this payout. Contact support with your gift reference if the funds do not
        appear in your MoMo wallet.
      </p>
      <footer className="done-footer">
        <Link to="/terms" target="_blank" rel="noopener">
          Terms
        </Link>
        <Link to="/privacy" target="_blank" rel="noopener">
          Privacy
        </Link>
        <Link to="/fees" target="_blank" rel="noopener">
          Fees
        </Link>
        <a
          href="https://www.coingecko.com/en/api?utm_source=gifto&utm_medium=referral"
          target="_blank"
          rel="noopener noreferrer"
        >
          FX rate & GHS quote provided by CoinGecko
        </a>
      </footer>
    </section>
  );
}

function DemoControls({ giftId }: { giftId: string }) {
  const location = useLocation();
  const navigate = useNavigate();
  if (!(import.meta.env.DEV && import.meta.env.VITE_DEMO === "true")) return null;
  const current = (new URLSearchParams(location.search).get("demo") || "default") as DemoScenario;
  return (
    <div className="demo-controls">
      <details>
        <summary>
          Demo controls <ChevronDown />
        </summary>
        <div>
          <label>
            Scenario
            <select
              className="select-control"
              value={current}
              onChange={(event) => {
                sessionStorage.removeItem(sessionKey(giftId));
                navigate(`/claim/${giftId}?demo=${event.target.value}`);
                window.location.reload();
              }}
            >
              {scenarios.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <button
            onClick={() => {
              sessionStorage.removeItem(sessionKey(giftId));
              navigate(`/claim/${giftId}${location.search}`);
              window.location.reload();
            }}
          >
            Restart flow
          </button>
        </div>
      </details>
    </div>
  );
}

export default function ClaimExperience() {
  const { giftId = "demo-gift" } = useParams();
  const location = useLocation();
  const routerNavigate = useNavigate();
  const demo =
    import.meta.env.DEV && import.meta.env.VITE_DEMO === "true"
      ? ((new URLSearchParams(location.search).get("demo") || "default") as DemoScenario)
      : "default";
  const [gift, setGift] = useState<GiftData | null>(null);
  const [flow, setFlow] = useState<FlowState>(() => readFlow(giftId));
  const [state, setState] = useState<"loading" | "ready" | "invalid" | "offline" | "unavailable">(
    "loading",
  );
  const [loadError, setLoadError] = useState("");
  const [help, setHelp] = useState(false);
  const update = (patch: Partial<FlowState>) => {
    const next = { ...readFlow(giftId), ...patch };
    writeFlow(giftId, next);
    setFlow(next);
  };
  const navigate = (path: string, options?: { replace?: boolean }) => routerNavigate(path, options);
  useEffect(() => {
    let active = true;
    setGift(null);
    setFlow(readFlow(giftId));
    setState("loading");
    setLoadError("");
    document.title = "Receive your gift · Gifto";
    let robots = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    if (!robots) {
      robots = document.createElement("meta");
      robots.name = "robots";
      document.head.appendChild(robots);
    }
    robots.content = "noindex, nofollow";
    let referrer = document.querySelector('meta[name="referrer"]') as HTMLMetaElement | null;
    if (!referrer) {
      referrer = document.createElement("meta");
      referrer.name = "referrer";
      document.head.appendChild(referrer);
    }
    referrer.content = "no-referrer";
    getGift(giftId)
      .then((result) => {
        if (active) {
          setGift(result);
          setState("ready");
        }
      })
      .catch((error) => {
        if (active) {
          setLoadError(error instanceof Error ? error.message : "Could not load this gift.");
          setState(
            error instanceof ClaimApiError && error.code === "offline"
              ? "offline"
              : error instanceof ClaimApiError && error.code === "unavailable"
                ? "unavailable"
                : "invalid",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [giftId, demo]);
  useEffect(() => {
    const online = () => state === "offline" && window.location.reload();
    const offline = () => setState("offline");
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
    };
  }, [state]);
  const screen = location.pathname.split("/").pop();
  useEffect(() => {
    if (state !== "ready" || !gift) return;
    const root = `/claim/${giftId}${location.search}`;
    if (screen === "receive" && !flow.revealed) navigate(root, { replace: true });
    if (screen === "confirm" && !flow.details) navigate(root, { replace: true });
    if (screen === "processing" && !flow.confirmed) navigate(root, { replace: true });
    if (screen === "done" && !flow.done) navigate(root, { replace: true });
  }, [state, gift, screen]);
  let content: ReactNode = <LoadingGift />;
  if (state === "invalid") content = <StateMessage kind="invalid" />;
  else if (state === "offline")
    content = (
      <section className="claim-state-card">
        <div className="state-illustration">
          <MessageCircle />
        </div>
        <h1>You're offline</h1>
        <p>Reconnect to the internet, then try again. Your progress is still here.</p>
        <ActionButton onClick={() => window.location.reload()}>Try again</ActionButton>
      </section>
    );
  else if (state === "unavailable")
    content = (
      <section className="claim-state-card">
        <div className="state-illustration">
          <MessageCircle />
        </div>
        <h1>Gift service unavailable</h1>
        <p>{loadError || "The live gift service is not configured yet. Try again later."}</p>
        <ActionButton onClick={() => window.location.reload()}>Try again</ActionButton>
      </section>
    );
  else if (screen === "done" && flow.done && gift) content = <DoneClaim gift={gift} flow={flow} />;
  else if (gift?.status === "claimed")
    content = <StateMessage kind="claimed" claimedAt={gift.claimedAt} />;
  else if (gift?.status === "expired") content = <StateMessage kind="expired" />;
  else if (gift) {
    if (screen === "receive")
      content = (
        <ReceiveDetails gift={gift} flow={flow} update={update} demo={demo} navigate={navigate} />
      );
    else if (screen === "confirm")
      content = <ConfirmClaim gift={gift} flow={flow} update={update} navigate={navigate} />;
    else if (screen === "processing")
      content = (
        <ProcessingClaim gift={gift} flow={flow} update={update} demo={demo} navigate={navigate} />
      );
    else if (screen === "done") content = <DoneClaim gift={gift} flow={flow} />;
    else content = <OpenGift gift={gift} flow={flow} update={update} navigate={navigate} />;
  }
  return (
    <main className="receiver-shell">
      <header className="receiver-header">
        <ClaimLogo />
        <span>Private gift</span>
      </header>
      <div className="receiver-content">{content}</div>
      <ClaimFooter onHelp={() => setHelp(true)} />
      {help && (
        <Sheet title="Need help?" onClose={() => setHelp(false)}>
          <div className="help-sheet">
            <MessageCircle />
            <h3>We’re here to help</h3>
            <p>Tell our team what happened and include your gift reference if you have one.</p>
            <a href="mailto:support@gifto.app">Contact Gifto support</a>
          </div>
        </Sheet>
      )}
      <DemoControls giftId={giftId} />
    </main>
  );
}
