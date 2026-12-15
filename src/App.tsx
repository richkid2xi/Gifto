import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { address, type Instruction } from "@solana/kit";
import { useClient } from "@solana/react";
import {
  useConnectedWallet,
  useConnect,
  useDisconnect,
  useSignMessage,
  useWallets,
} from "@solana/kit-plugin-wallet/react";
import {
  ArrowRight,
  Bell,
  Check,
  ChevronDown,
  CircleDollarSign,
  Clock3,
  Copy,
  Gift,
  Home,
  Link2,
  Menu,
  MessageCircle,
  MoreHorizontal,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  WalletCards,
  X,
} from "./components/Icons";
import { InstallAppButton } from "./components/InstallAppButton";
import { PushNotifications } from "./components/PushNotifications";
import { buildWhatsAppShareText, shareOnWhatsApp } from "./lib/whatsapp";
import { QRCodeCanvas } from "qrcode.react";
import { copyToClipboard } from "./lib/clipboard";
import {
  formatWalletAddress,
  readSenderDisplayName,
  saveSenderDisplayName,
} from "./lib/senderProfile";
import {
  createMockGiftDraft,
  generateGiftPinCode,
  readMockGiftDraft,
  saveMockGiftDraft,
  type MockGiftDraft,
} from "./lib/mockGift";
import {
  mockDeliveryFeeRate,
  mockExpiryOptions,
  mockProfile,
  mockServiceFeeRate,
} from "./lib/mockAppData";
import {
  getActiveWorkspace,
  setActiveWorkspace,
  subscribeToWorkspaceUpdates,
  walletWorkspaces,
  type WalletWorkspace,
} from "./lib/mockWorkspace";
import {
  authorizeLiveWalletFeedback,
  confirmLiveReclaim,
  confirmLiveTransfer,
  createLiveQuote,
  createLiveWalletFeedbackChallenge,
  describeSignError,
  getCachedLiveWalletBalances,
  getCachedLiveWalletTransfers,
  getLiveLiquidityStatus,
  getLiveMarketInsights,
  getLiveRates,
  getLiveWalletBalances,
  getLiveWalletFeedback,
  getLiveWalletTransfers,
  GiftoApiError,
  prepareLiveReclaim,
  prepareLiveTransfer,
  type ConfirmedTransfer,
  type GiftAsset,
  type LiveLiquidityStatus,
  type LiveMarketInsights,
  type LiveQuote,
  type LiveRates,
  type LiveTransferStatus,
  type LiveWalletBalances,
  type LiveWalletFeedback,
  type LiveWalletTransfer,
  type PreparedTransfer,
} from "./lib/giftoApi";
import { solanaClient, type SolanaClient } from "./lib/solana/client";
import { UI_ENABLED_ASSETS, getUiEnabledAssets, isAssetUiEnabled } from "./lib/tokenRegistry";

const supportedGiftAssets: ReadonlyArray<GiftAsset> = UI_ENABLED_ASSETS;

const walletFeedbackCache = new Map<string, LiveWalletFeedback[]>();

function useLiveWalletData() {
  const client = useClient<SolanaClient>();
  const connectedWallet = useConnectedWallet(client);
  const { dispatchAsync: signMessage } = useSignMessage(client);
  const walletAddress = connectedWallet?.account.address;
  const [balances, setBalances] = useState<LiveWalletBalances | null>(null);
  const [transfers, setTransfers] = useState<LiveWalletTransfer[] | null>(null);
  const [privateFeedback, setPrivateFeedback] = useState<LiveWalletFeedback[]>([]);
  const [feedbackLoaded, setFeedbackLoaded] = useState(false);
  const [dataWalletAddress, setDataWalletAddress] = useState<string | undefined>();
  const [balanceError, setBalanceError] = useState("");
  const [transfersError, setTransfersError] = useState("");
  const [feedbackError, setFeedbackError] = useState("");
  const [balancesLoading, setBalancesLoading] = useState(false);
  const [transfersLoading, setTransfersLoading] = useState(false);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    setDataWalletAddress(walletAddress);
    const cachedBalances = walletAddress ? getCachedLiveWalletBalances(walletAddress) : null;
    const cachedTransfers = walletAddress ? getCachedLiveWalletTransfers(walletAddress) : null;
    const cachedFeedback = walletAddress ? walletFeedbackCache.get(walletAddress) : undefined;
    setBalances(cachedBalances);
    setTransfers(cachedTransfers);
    setPrivateFeedback(cachedFeedback ?? []);
    setFeedbackLoaded(cachedFeedback !== undefined);
    setBalanceError("");
    setTransfersError("");
    setFeedbackError("");
    if (!walletAddress) {
      setBalancesLoading(false);
      setTransfersLoading(false);
      return () => {
        active = false;
      };
    }

    setBalancesLoading(cachedBalances === null);
    setTransfersLoading(cachedTransfers === null);
    getLiveWalletBalances(walletAddress)
      .then((result) => {
        if (active) setBalances(result);
      })
      .catch((error: unknown) => {
        if (active)
          setBalanceError(
            error instanceof Error ? error.message : "Wallet balances could not be loaded.",
          );
      })
      .finally(() => {
        if (active) setBalancesLoading(false);
      });
    getLiveWalletTransfers(walletAddress, { forceRefresh: refreshKey > 0 })
      .then((result) => {
        if (active) setTransfers(result);
      })
      .catch((error: unknown) => {
        if (active)
          setTransfersError(
            error instanceof Error ? error.message : "Transfer history could not be loaded.",
          );
      })
      .finally(() => {
        if (active) setTransfersLoading(false);
      });
    getLiveWalletFeedback(walletAddress)
      .then((response) => {
        if (active) {
          walletFeedbackCache.set(walletAddress, response.feedback);
          setPrivateFeedback(response.feedback);
          setFeedbackLoaded(true);
        }
      })
      .catch(() => {
        // Silent check: user can still unlock explicitly via wallet signature
      });

    return () => {
      active = false;
    };
  }, [walletAddress, refreshKey]);

  const loadPrivateFeedback = async () => {
    if (!walletAddress || feedbackLoading) return;
    setFeedbackLoading(true);
    setFeedbackError("");
    try {
      let response;
      try {
        response = await getLiveWalletFeedback(walletAddress);
      } catch (error) {
        if (!(error instanceof GiftoApiError) || error.status !== 401) throw error;
        const challenge = await createLiveWalletFeedbackChallenge(walletAddress);
        const signature = await signMessage(new TextEncoder().encode(challenge.message));
        const signatureBase64 = btoa(String.fromCharCode(...signature));
        await authorizeLiveWalletFeedback(walletAddress, challenge.nonce, signatureBase64);
        response = await getLiveWalletFeedback(walletAddress);
      }
      walletFeedbackCache.set(walletAddress, response.feedback);
      setPrivateFeedback(response.feedback);
      setFeedbackLoaded(true);
    } catch (error) {
      setFeedbackError(
        error instanceof Error ? error.message : "Could not load recipient feedback.",
      );
    } finally {
      setFeedbackLoading(false);
    }
  };

  const hasCurrentWalletData = dataWalletAddress === walletAddress;
  return {
    walletAddress,
    balances: hasCurrentWalletData ? balances : null,
    transfers: hasCurrentWalletData ? transfers : null,
    balanceError: hasCurrentWalletData ? balanceError : "",
    transfersError: hasCurrentWalletData ? transfersError : "",
    balancesLoading: hasCurrentWalletData ? balancesLoading : Boolean(walletAddress),
    transfersLoading: hasCurrentWalletData ? transfersLoading : Boolean(walletAddress),
    privateFeedback: hasCurrentWalletData ? privateFeedback : [],
    feedbackLoaded: hasCurrentWalletData && feedbackLoaded,
    feedbackError: hasCurrentWalletData ? feedbackError : "",
    feedbackLoading,
    loadPrivateFeedback,
    refresh: () => setRefreshKey((current) => current + 1),
  };
}

type ToastKind = "success" | "info" | "error";
function notify(message: string, detail = "", kind: ToastKind = "success") {
  window.dispatchEvent(new CustomEvent("gifto:toast", { detail: { message, detail, kind } }));
}

async function copyAndNotify(value: string, message: string, detail = "") {
  try {
    await copyToClipboard(value);
    notify(message, detail);
    return true;
  } catch (error) {
    notify(
      "Could not copy to clipboard",
      error instanceof Error ? error.message : "Please copy the text manually.",
      "error",
    );
    return false;
  }
}

function formatGhs(value: number) {
  return `GH¢${value.toLocaleString("en-GH", { maximumFractionDigits: 2 })}`;
}

function normalizeAmountInput(value: string) {
  const cleaned = value.replace(/[^\d.]/g, "");
  const decimalIndex = cleaned.indexOf(".");
  const wholePart = (decimalIndex < 0 ? cleaned : cleaned.slice(0, decimalIndex)).replace(
    /^0+(?=\d)/,
    "",
  );
  const fractionalPart =
    decimalIndex < 0
      ? ""
      : cleaned
          .slice(decimalIndex + 1)
          .replace(/\./g, "")
          .slice(0, 2);
  const whole = wholePart || (decimalIndex >= 0 ? "0" : "");
  return decimalIndex < 0 ? whole : `${whole}.${fractionalPart}`;
}

function downloadGiftQr(giftId: string) {
  const canvas = document.getElementById("gifto-gift-qr");
  if (!(canvas instanceof HTMLCanvasElement)) {
    notify("QR code is not ready", "Try again after the code has loaded.", "error");
    return;
  }
  try {
    const link = document.createElement("a");
    link.download = `gifto-${giftId}-qr.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
    notify("QR code downloaded", "Share the PNG image to share this gift link.");
  } catch (error) {
    notify(
      "Could not download QR code",
      error instanceof Error ? error.message : "Try again.",
      "error",
    );
  }
}

let toastSequence = 0;

export function ToastViewport() {
  const [toasts, setToasts] = useState<
    { id: number; message: string; detail: string; kind: ToastKind }[]
  >([]);
  useEffect(() => {
    const onToast = (event: Event) => {
      const payload = (event as CustomEvent).detail;
      const id = ++toastSequence;
      setToasts((current) => [...current.slice(-2), { id, ...payload }]);
      window.setTimeout(
        () => setToasts((current) => current.filter((toast) => toast.id !== id)),
        3200,
      );
    };
    window.addEventListener("gifto:toast", onToast);
    return () => window.removeEventListener("gifto:toast", onToast);
  }, []);
  return (
    <div className="toast-viewport" aria-live="polite">
      {toasts.map((toast) => (
        <div
          className={`system-toast toast-${toast.kind}`}
          key={toast.id}
          role={toast.kind === "error" ? "alert" : "status"}
        >
          <span>{toast.kind === "error" ? <X /> : <Check />}</span>
          <div>
            <strong>{toast.message}</strong>
            {toast.detail && <small>{toast.detail}</small>}
          </div>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setToasts((current) => current.filter((item) => item.id !== toast.id))}
          >
            <X />
          </button>
        </div>
      ))}
    </div>
  );
}

function useRoute() {
  const navigate = useNavigate();
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const update = () => setPath(window.location.pathname);
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);
  const go = (to: string) => {
    navigate(to);
    setPath(to);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  return { path, go };
}

function Logo({ onClick }: { onClick?: () => void }) {
  return (
    <button className="logo" onClick={onClick} aria-label="Gifto home">
      <span className="logo-mark">
        <Gift size={17} />
      </span>
      Gifto
    </button>
  );
}

function Button({
  children,
  kind = "primary",
  className = "",
  onClick,
  disabled,
}: {
  children: ReactNode;
  kind?: "primary" | "secondary" | "ghost" | "mint";
  className?: string;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button className={`button ${kind} ${className}`} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

function Modal({
  title,
  eyebrow,
  children,
  onClose,
  footer,
  dismissible = true,
}: {
  title: string;
  eyebrow?: string;
  children: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
  dismissible?: boolean;
}) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => dismissible && event.key === "Escape" && onClose();
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [dismissible, onClose]);
  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => dismissible && event.target === event.currentTarget && onClose()}
    >
      <section className="modal-card" role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <div>
            {eyebrow && <span className="eyebrow">{eyebrow}</span>}
            <h2>{title}</h2>
          </div>
          {dismissible && (
            <button onClick={onClose} aria-label="Close">
              <X />
            </button>
          )}
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </section>
    </div>
  );
}

function StatusChip({ status }: { status: string }) {
  return (
    <span className={`status status-${status.toLowerCase().replace(" ", "-")}`}>{status}</span>
  );
}

function HealthBadge({ health }: { health: "Liquid" | "Thin" | "Risky" }) {
  return <span className={`health health-${health.toLowerCase()}`}>{health}</span>;
}

function Money({
  value,
  token,
  large = false,
}: {
  value: number | string;
  token?: string;
  large?: boolean;
}) {
  return (
    <div className={`money ${large ? "money-large" : ""}`}>
      <strong>GH¢{typeof value === "number" ? value.toLocaleString() : value}</strong>
      {token && <small>{token}</small>}
    </div>
  );
}

function SolanaIcon({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" fill="#14F195" />
      <path
        d="M8 12c0-2.2 1.8-4 4-4s4 1.8 4 4-1.8 4-4 4"
        fill="none"
        stroke="#000"
        strokeWidth="2.5"
      />
    </svg>
  );
}

function FloatingConverter({ inApp = false }: { inApp?: boolean }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("1");
  const [asset, setAsset] = useState<GiftAsset>("USDC");
  const [currency, setCurrency] = useState<"ghs" | "usd">("ghs");
  const [rates, setRates] = useState<
    Partial<Record<GiftAsset, { ghs: string | number; usd: string | number }>>
  >({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [result, setResult] = useState<number | null>(null);

  const loadRates = async () => {
    setLoading(true);
    try {
      const response = await getLiveRates();
      setRates(response.rates);
      setError("");
    } catch {
      setError("Live CoinGecko rates unavailable.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRates();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const activeEntry = rates[asset];
  const unitPrice = activeEntry
    ? Number(currency === "ghs" ? activeEntry.ghs : activeEntry.usd)
    : NaN;

  useEffect(() => {
    if (!amount || !Number.isFinite(unitPrice) || unitPrice <= 0 || loading) {
      setResult(null);
      return;
    }
    const amountNum = Number(amount);
    if (!Number.isFinite(amountNum) || amountNum < 0) {
      setResult(null);
      return;
    }
    setResult(amountNum * unitPrice);
  }, [amount, unitPrice, loading]);

  return (
    <div className={`floating-converter ${inApp ? "in-app" : ""}`}>
      {open && (
        <div
          className="floating-converter-popover"
          role="dialog"
          aria-label="CoinGecko live converter"
        >
          <div className="converter-header">
            <span className="converter-title">
              <img src="/coingecko.svg" alt="CoinGecko" className="coingecko-logo-xs" />
              Live CoinGecko Converter
            </span>
            <div className="converter-header-actions">
              <button
                type="button"
                className="converter-close"
                onClick={() => void loadRates()}
                aria-label="Refresh live rates"
                title="Refresh rates"
              >
                <RefreshCw size={14} />
              </button>
              <button
                type="button"
                className="converter-close"
                onClick={() => setOpen(false)}
                aria-label="Close converter"
              >
                <X size={16} />
              </button>
            </div>
          </div>
          <div className="converter-body">
            <div className="converter-row">
              <label htmlFor="converter-amount">Amount</label>
              <input
                id="converter-amount"
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                min="0"
                step="0.01"
                placeholder="1"
              />
            </div>
            <div className="converter-grid">
              <div className="converter-row">
                <label htmlFor="converter-asset">Token</label>
                <select
                  id="converter-asset"
                  value={asset}
                  onChange={(e) => setAsset(e.target.value as GiftAsset)}
                >
                  <option value="USDC">USDC</option>
                  <option value="SOL">SOL</option>
                  <option value="PYTH">PYTH</option>
                </select>
              </div>
              <div className="converter-row">
                <label htmlFor="converter-currency">Currency</label>
                <select
                  id="converter-currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as "ghs" | "usd")}
                >
                  <option value="ghs">GHS (GH¢)</option>
                  <option value="usd">USD ($)</option>
                </select>
              </div>
            </div>
            {result !== null && (
              <div className="converter-result">
                <small>
                  1 {asset} = {currency === "ghs" ? "GH¢" : "$"}
                  {unitPrice.toLocaleString("en-GH", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: unitPrice < 1 ? 4 : 2,
                  })}
                </small>
                <strong>
                  {currency === "ghs" ? "GH¢" : "$"}
                  {result.toLocaleString("en-GH", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </strong>
              </div>
            )}
            {loading && <div className="converter-loading">Loading live rates…</div>}
            {error && <div className="converter-error">{error}</div>}
            <a
              href="https://www.coingecko.com/en/api?utm_source=gifto&utm_medium=referral"
              target="_blank"
              rel="noopener noreferrer"
              className="converter-attribution"
            >
              Live price data by CoinGecko
            </a>
          </div>
        </div>
      )}
      <button
        type="button"
        className={`floating-converter-trigger ${open ? "active" : ""}`}
        onClick={() => setOpen(!open)}
        aria-label={open ? "Close CoinGecko live converter" : "Open CoinGecko live converter"}
        aria-expanded={open}
        title="Live CoinGecko converter"
      >
        <img src="/coingecko.svg" alt="CoinGecko" className="coingecko-logo-sm" />
        <span>
          {Number.isFinite(unitPrice) && unitPrice > 0
            ? `${asset} · ${currency === "ghs" ? "GH¢" : "$"}${unitPrice.toLocaleString("en-GH", { maximumFractionDigits: 2 })}`
            : "Live rates"}
        </span>
      </button>
    </div>
  );
}

function ThemeButton({ dark, setDark }: { dark: boolean; setDark: (v: boolean) => void }) {
  return (
    <button className="icon-button" onClick={() => setDark(!dark)} aria-label="Toggle theme">
      {dark ? "L" : "D"}
    </button>
  );
}

function PublicNav({
  go,
  dark,
  setDark,
}: {
  go: (to: string) => void;
  dark: boolean;
  setDark: (v: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 24);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  return (
    <nav className={`public-nav container ${scrolled ? "nav-scrolled" : ""}`}>
      <Logo onClick={() => go("/")} />
      <div className={`nav-links ${open ? "open" : ""}`}>
        <a href="#how" onClick={() => setOpen(false)}>
          How it works
        </a>
        <a href="#why" onClick={() => setOpen(false)}>
          Why Gifto
        </a>
        <a href="#faq" onClick={() => setOpen(false)}>
          FAQ
        </a>
        <Button className="nav-launch-mobile" onClick={() => go("/connect")}>
          Launch app <ArrowRight size={16} />
        </Button>
      </div>
      <div className="nav-actions">
        <Button className="nav-launch" onClick={() => go("/connect")}>
          Launch app <ArrowRight size={16} />
        </Button>
        <ThemeButton dark={dark} setDark={setDark} />
        <button className="menu-button" onClick={() => setOpen(!open)}>
          {open ? <X /> : <Menu />}
        </button>
      </div>
    </nav>
  );
}

function PhoneMockup({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`phone ${compact ? "phone-compact" : ""}`}>
      <div className="phone-top">
        <span>9:41</span>
        <i />
      </div>
      <div className="phone-logo">
        <span className="logo-mark">
          <Gift size={14} />
        </span>
      </div>
      <div className="phone-content">
        <span className="eyebrow">A gift for you</span>
        <div className="avatar avatar-ama">AM</div>
        <h3>Ama sent you</h3>
        <Money value={382} large />
        <p>“For all the ways you show up. Enjoy something nice.”</p>
        <Button className="full">Receive money</Button>
        <small>No wallet needed. Paid to your MoMo.</small>
      </div>
    </div>
  );
}

function MarketSparkline({ points, positive }: { points: number[]; positive: boolean }) {
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const width = 180;
  const height = 44;
  const coords = points
    .map((point, index) => {
      const x = (index / (points.length - 1)) * width;
      const y = height - ((point - min) / range) * (height - 8) - 4;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg
      className="sparkline-svg"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={positive ? "#109d68" : "#d97706"}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords}
      />
    </svg>
  );
}

function Landing({
  go,
  dark,
  setDark,
}: {
  go: (to: string) => void;
  dark: boolean;
  setDark: (v: boolean) => void;
}) {
  const [amount, setAmount] = useState(400);
  const [calcAsset, setCalcAsset] = useState<GiftAsset>("USDC");
  const [liveRates, setLiveRates] = useState<LiveRates | null>(null);
  const [marketInsights, setMarketInsights] = useState<LiveMarketInsights | null>(null);
  const [ratesLoading, setRatesLoading] = useState(true);
  const [ratesError, setRatesError] = useState("");
  const [legal, setLegal] = useState<"terms" | "privacy" | "fees" | null>(null);
  useEffect(() => {
    let active = true;
    setRatesLoading(true);
    getLiveRates()
      .then((result) => {
        if (active) {
          setLiveRates(result);
          setRatesError("");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setRatesError(
            error instanceof Error ? error.message : "Live CoinGecko rates are unavailable.",
          );
        }
      })
      .finally(() => {
        if (active) setRatesLoading(false);
      });
    getLiveMarketInsights()
      .then((insights) => {
        if (active) setMarketInsights(insights);
      })
      .catch(() => {
        // Landing market insights card handles unavailable state gracefully.
      });
    return () => {
      active = false;
    };
  }, []);
  const serviceFee = Math.max(0, amount * mockServiceFeeRate);
  const deliveryEstimate = Math.max(0, amount * mockDeliveryFeeRate);
  const receive = Math.max(0, Math.round(amount - serviceFee - deliveryEstimate));
  const serviceFeePercent = mockServiceFeeRate * 100;
  const activeRate = liveRates ? Number(liveRates.rates[calcAsset]?.ghs) : null;
  const tokenEquivalent = activeRate && activeRate > 0 ? amount / activeRate : null;
  const tokenLabel =
    tokenEquivalent !== null
      ? `${tokenEquivalent.toFixed(calcAsset === "USDC" ? 2 : 4)} ${calcAsset}`
      : ratesLoading
        ? `Loading ${calcAsset} rate…`
        : `${calcAsset} rate unavailable`;
  const faqs = [
    [
      "Does the person receiving need a wallet?",
      "No. They only need a Ghanaian mobile money number.",
    ],
    [
      "What happens if they do not claim it?",
      "When the gift expires, you can reclaim the full unclaimed amount.",
    ],
    ["Which MoMo networks work?", "Gifto supports MTN, Telecel and AT Mobile Money."],
    ["How long does payment take?", "Most successful gifts arrive in about four minutes."],
    [
      "What does Gifto charge?",
      `Gifto charges ${serviceFeePercent}% of the gift amount to keep the platform running, monitored and safe. Delivery and conversion costs are shown separately before you approve.`,
    ],
    [
      "Can I protect a gift?",
      "Yes. Add an optional PIN and share it separately with the receiver.",
    ],
  ];
  return (
    <main className={`site ${dark ? "dark" : ""}`}>
      <PublicNav go={go} dark={dark} setDark={setDark} />
      <section className="hero container">
        <div className="hero-copy">
          <h1>Send money to anyone in Ghana.</h1>
          <h2 className="muted-headline">They get cedis, not crypto.</h2>
          <p>
            You fund the gift, we create a private link, and the person you choose receives Ghana
            cedis in their mobile money account.
          </p>
          <div className="button-row">
            <Button onClick={() => go("/connect")}>
              Send a gift <ArrowRight size={16} />
            </Button>
            <Button
              kind="secondary"
              onClick={() => document.querySelector("#how")?.scrollIntoView({ behavior: "smooth" })}
            >
              See how it works
            </Button>
          </div>
          <div className="hero-install">
            <InstallAppButton />
          </div>
          <div className="hero-proof">
            <div className="avatar-stack">
              <span>AM</span>
              <span>KO</span>
              <span>EO</span>
            </div>
            <small>No wallet or new account needed for the receiver</small>
          </div>
        </div>
        <div className="hero-visual">
          <div className="glow-orb" />
          <PhoneMockup />
          <div className="floating-note note-top">
            <Check size={14} /> Rate locked
          </div>
          <div className="floating-note note-bottom">
            <Clock3 size={14} /> Mobile money delivery
          </div>
        </div>
      </section>

      <section className="calculator container">
        <div>
          <span className="section-index">01 / TRY IT</span>
          <h2>Know the amount before you send.</h2>
          <p>
            The estimate includes Gifto’s {serviceFeePercent}% service fee and expected delivery
            costs.
          </p>
        </div>
        <div className="calculator-card">
          <label>You send</label>
          <div className="amount-input">
            <span>GH¢</span>
            <input
              type="number"
              min="0"
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
            />
          </div>
          <div className="filter-chips">
            {supportedGiftAssets.map((asset) => (
              <button
                type="button"
                key={asset}
                className={calcAsset === asset ? "active" : ""}
                onClick={() => setCalcAsset(asset)}
              >
                {asset}
              </button>
            ))}
          </div>
          <div className="calc-result">
            <div>
              <small>They would receive about</small>
              <Money value={receive} token={tokenLabel} large />
            </div>
            <span className="live-dot">
              <i />{" "}
              {activeRate
                ? `CoinGecko · GH¢${activeRate.toLocaleString("en-GH", { maximumFractionDigits: 2 })} / ${calcAsset}`
                : ratesLoading
                  ? "Loading CoinGecko rate…"
                  : "Live rate unavailable"}
            </span>
          </div>
          {ratesError && (
            <p className="inline-warning" role="status">
              {ratesError}
            </p>
          )}
          <div className="calc-fees">
            <span>
              <label>Gifto service fee · {serviceFeePercent}%</label>
              <strong>GH¢{serviceFee.toFixed(2)}</strong>
            </span>
            <span>
              <label>Estimated delivery</label>
              <strong>GH¢{deliveryEstimate.toFixed(2)}</strong>
            </span>
            <button onClick={() => setLegal("fees")}>How fees work</button>
          </div>
        </div>
      </section>

      <section id="how" className="section dark-panel">
        <div className="container">
          <span className="section-index">02 / HOW IT WORKS</span>
          <div className="section-heading">
            <h2>Fund it. Share it. They receive cedis.</h2>
            <p>
              A straightforward flow for the sender and a familiar MoMo payout for the receiver.
            </p>
          </div>
          <div className="step-grid">
            {[
              [
                "01",
                "Lock it",
                "Choose an amount and approve it securely from your wallet.",
                <ShieldCheck />,
              ],
              [
                "02",
                "Share the link",
                "Send a private gift link anywhere you already chat.",
                <Link2 />,
              ],
              [
                "03",
                "They get MoMo",
                "They enter a number and receive Ghana cedis.",
                <MessageCircle />,
              ],
            ].map(([n, title, text, icon]) => (
              <article className="step-card" key={String(n)}>
                <div className="step-icon">{icon}</div>
                <span>{n}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="coingecko" className="section container coingecko-section">
        <div className="coingecko-header">
          <div>
            <span className="section-index">03 / POWERED BY COINGECKO API</span>
            <h2>Real-time Solana-to-GHS market intelligence.</h2>
            <p>
              Every gift quote, 7-day volatility check, wallet valuation, and treasury coverage
              calculation is driven live by CoinGecko.
            </p>
          </div>
          <a
            className="coingecko-pill-link"
            href="https://www.coingecko.com/en/api?utm_source=gifto&utm_medium=referral"
            target="_blank"
            rel="noopener noreferrer"
          >
            <img src="/coingecko.svg" alt="CoinGecko" className="coingecko-logo-sm" />
            <span>Data by CoinGecko API</span>
            <ArrowRight size={14} />
          </a>
        </div>
        <div className="coingecko-cards">
          {(["USDC", "SOL"] as const).map((asset) => {
            const insight = marketInsights?.assets[asset];
            const change = insight?.change24hPct ?? null;
            const positive = change === null || change >= 0;
            return (
              <article className="coingecko-market-card" key={asset}>
                <div className="coingecko-card-top">
                  <div className="coingecko-asset-id">
                    <span className={`token-logo ${asset.toLowerCase()}`}>{asset[0]}</span>
                    <div>
                      <strong>{asset === "USDC" ? "USD Coin (USDC)" : "Solana (SOL)"}</strong>
                      <small>7-day GHS trend · CoinGecko</small>
                    </div>
                  </div>
                  <div className="coingecko-badges">
                    <span className={`change-pill ${positive ? "up" : "down"}`}>
                      {change !== null
                        ? `${change >= 0 ? "+" : ""}${change.toFixed(2)}% (24h)`
                        : "Live"}
                    </span>
                    {insight && (
                      <HealthBadge health={insight.routeHealth === "Liquid" ? "Liquid" : "Thin"} />
                    )}
                  </div>
                </div>
                <div className="coingecko-card-metrics">
                  <div>
                    <small>Live rate in Ghana cedis</small>
                    <strong>
                      {insight
                        ? `GH¢${insight.priceGhs.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                        : "Loading…"}
                    </strong>
                    {insight && insight.priceUsd > 0 && (
                      <small>
                        $
                        {insight.priceUsd.toLocaleString("en-US", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}{" "}
                        USD
                        {insight.volume24hGhs
                          ? ` · 24h Vol GH¢${Math.round(insight.volume24hGhs).toLocaleString("en-GH")}`
                          : ""}
                      </small>
                    )}
                  </div>
                  {insight && insight.sparklineGhs.length > 1 && (
                    <MarketSparkline points={insight.sparklineGhs} positive={positive} />
                  )}
                </div>
              </article>
            );
          })}
        </div>
        <div className="coingecko-pillars">
          {[
            [
              "Live Quote Engine",
              "Locks GHS-to-SOL/USDC conversion rates for 120s before wallet signing.",
            ],
            [
              "7-Day Route Health",
              "Uses 24h volatility & 7-day history to flag Liquid vs. Volatile routes.",
            ],
            [
              "Portfolio Valuation",
              "Prices your connected Solana Devnet wallet balances in GH¢ in real time.",
            ],
            [
              "Treasury Off-Ramp",
              "Values on-chain Solana Treasury reserves in GHS against off-ramp settlement float.",
            ],
          ].map(([title, copy]) => (
            <div className="coingecko-pillar" key={title}>
              <strong>{title}</strong>
              <p>{copy}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="why" className="section container">
        <span className="section-index">04 / WHY GIFTO</span>
        <div className="why-layout">
          <div>
            <h2>The receiver only sees what matters.</h2>
            <p>
              Their amount, their MoMo network and when the money arrives. Technical settlement
              details stay out of the way.
            </p>
          </div>
          <div className="feature-list">
            {[
              ["No wallet needed", "A MoMo number is all they need."],
              ["Cedis, always", "Every important value begins with GH¢."],
              ["Health checked", "We warn you before a route gets expensive."],
              ["Never left behind", "Unclaimed gifts can return to you."],
            ].map(([a, b], i) => (
              <div className="feature-row" key={a}>
                <span>0{i + 1}</span>
                <div>
                  <h3>{a}</h3>
                  <p>{b}</p>
                </div>
                <ArrowRight />
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section trust-section">
        <div className="container">
          <div className="trust-card">
            <ShieldCheck />
            <h2>You approve the full cost.</h2>
            <p>
              Gifto keeps {serviceFeePercent}% of each gift to operate the service, monitor payouts
              and support customers. You see this fee before signing.
            </p>
            <div className="trust-points">
              <span>Reclaim if unclaimed</span>
              <span>Optional PIN</span>
              <span>Itemised fees</span>
            </div>
          </div>
        </div>
      </section>

      <section id="faq" className="section container faq">
        <div>
          <span className="section-index">05 / FAQ</span>
          <h2>
            Good questions.
            <br />
            Clear answers.
          </h2>
        </div>
        <div>
          {faqs.map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <ChevronDown />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="container final-cta">
        <div>
          <span className="eyebrow">Ready when you are</span>
          <h2>Send a gift straight to someone’s MoMo.</h2>
        </div>
        <Button kind="mint" onClick={() => go("/connect")}>
          Send a gift <ArrowRight />
        </Button>
      </section>
      <footer className="footer footer-rich container">
        <div className="footer-brand">
          <Logo onClick={() => go("/")} />
          <p>Send money to Ghanaian MoMo accounts with one private link.</p>
        </div>
        <div className="footer-links">
          <strong>Product</strong>
          <button onClick={() => document.querySelector("#how")?.scrollIntoView()}>
            How it works
          </button>
          <button onClick={() => setLegal("fees")}>Fees</button>
          <button onClick={() => go("/connect")}>Launch app</button>
        </div>
        <div className="footer-links">
          <strong>Legal</strong>
          <button onClick={() => setLegal("terms")}>Terms of service</button>
          <button onClick={() => setLegal("privacy")}>Privacy policy</button>
          <button onClick={() => setLegal("fees")}>Fee disclosure</button>
        </div>
        <div className="footer-meta">
          <span>Price data by CoinGecko</span>
          <span>Built on Solana</span>
          <span>© 2025 Gifto</span>
        </div>
      </footer>
      {legal && (
        <Modal
          title={
            legal === "terms"
              ? "Terms of service"
              : legal === "privacy"
                ? "Privacy policy"
                : "Fee disclosure"
          }
          eyebrow="GIFTO · LEGAL"
          onClose={() => setLegal(null)}
          footer={<Button onClick={() => setLegal(null)}>I understand</Button>}
        >
          {legal === "terms" && (
            <div className="legal-copy">
              <p>
                By using Gifto, you confirm that you are legally able to send the funds and that the
                recipient information you provide is accurate.
              </p>
              <h3>Gift creation</h3>
              <p>
                A gift is created only after you approve the final quote in your connected wallet.
                Unclaimed gifts may be reclaimed after their stated expiry.
              </p>
              <h3>Payouts</h3>
              <p>
                Mobile money payouts depend on the recipient’s network and correct account details.
                Gifto may pause a payout when checks are required to protect users.
              </p>
              <h3>Fees</h3>
              <p>
                Gifto’s {serviceFeePercent}% service fee and any estimated delivery costs are shown
                before approval and included in your final quote.
              </p>
            </div>
          )}
          {legal === "privacy" && (
            <div className="legal-copy">
              <p>
                Gifto collects only the information required to create, deliver and support a gift.
              </p>
              <h3>Information we use</h3>
              <p>
                This can include wallet addresses, recipient names, mobile money numbers,
                transaction references and support messages.
              </p>
              <h3>How it is used</h3>
              <p>
                We use this information to process payouts, prevent misuse, resolve support requests
                and meet legal obligations. We do not sell personal information.
              </p>
              <h3>Your choices</h3>
              <p>
                You may contact support to request access or deletion where applicable. Some
                transaction records must be retained for safety and compliance.
              </p>
            </div>
          )}
          {legal === "fees" && (
            <div className="legal-copy">
              <div className="fee-callout">
                <strong>{serviceFeePercent}%</strong>
                <span>Gifto service fee on every gift</span>
              </div>
              <p>
                This fee keeps Gifto operating, funds payout monitoring and helps us support senders
                and receivers when something goes wrong.
              </p>
              <h3>Other costs</h3>
              <p>
                Conversion, delivery and network costs vary. They are listed separately in the
                review screen before you sign.
              </p>
              <h3>No hidden deductions</h3>
              <p>
                The receiver’s estimated GH¢ amount and the total charged to you are both shown
                before approval.
              </p>
            </div>
          )}
        </Modal>
      )}
    </main>
  );
}

function ConnectPage({ go }: { go: (to: string) => void }) {
  const client = useClient<SolanaClient>();
  const wallets = useWallets(client);
  const connectedWallet = useConnectedWallet(client);
  const connectWallet = useConnect(client);
  const [state, setState] = useState<"default" | "connecting" | "error" | "not-installed">(
    "default",
  );
  const [pendingWorkspace, setPendingWorkspace] = useState<WalletWorkspace | null>(null);
  useEffect(() => {
    if (
      !pendingWorkspace ||
      connectedWallet?.wallet.name !== pendingWorkspace ||
      !connectedWallet.account
    )
      return;
    try {
      setActiveWorkspace(pendingWorkspace);
      setPendingWorkspace(null);
      go("/app");
    } catch (error) {
      setPendingWorkspace(null);
      setState("error");
      notify(
        "Could not save wallet selection",
        error instanceof Error ? error.message : "Try again.",
        "error",
      );
    }
  }, [connectedWallet, go, pendingWorkspace]);
  const connect = async (workspace: WalletWorkspace) => {
    const wallet = wallets.find(
      (candidate) => candidate.name.toLowerCase() === workspace.toLowerCase(),
    );
    if (!wallet) {
      setState("not-installed");
      return;
    }
    setPendingWorkspace(null);
    setState("connecting");
    try {
      await connectWallet.dispatch(wallet);
      setPendingWorkspace(workspace);
    } catch (error) {
      setState("error");
      setPendingWorkspace(null);
      notify(
        "Wallet connection failed",
        error instanceof Error ? error.message : "Approve the connection request and try again.",
        "error",
      );
    }
  };
  return (
    <main className="connect-page">
      <header className="simple-header">
        <Logo onClick={() => go("/")} />
        <button onClick={() => go("/")}>
          <X />
        </button>
      </header>
      <section className="connect-card">
        <span className="eyebrow">LET’S BEGIN</span>
        <h1>Connect your wallet to start gifting</h1>
        <p>Choose the wallet you already use. It stays in your control.</p>
        <div className="wallet-options">
          {walletWorkspaces.map((workspace, i) => (
            <button
              key={workspace}
              disabled={connectWallet.isRunning}
              onClick={() => void connect(workspace)}
            >
              <span className={`wallet-logo w${i}`}>{workspace[0]}</span>
              <strong>{workspace}</strong>
              <ArrowRight />
            </button>
          ))}
        </div>
        <div className="connect-install-row">
          <InstallAppButton label="Install Gifto app" />
        </div>
        {state === "connecting" && (
          <div className="inline-message">
            <span className="spinner" />
            Approve the connection request in your wallet…
          </div>
        )}
        {state === "not-installed" && (
          <div className="inline-message error">
            This wallet was not detected. Install or enable it, then refresh this page.
          </div>
        )}
        {state === "error" && (
          <div className="inline-message error">
            The wallet did not connect. Check the wallet request and try again.
          </div>
        )}
        {connectedWallet && (
          <small className="security-note">
            Connected: {formatWalletAddress(connectedWallet.account.address)}
          </small>
        )}
        <button className="text-link" onClick={() => setState("not-installed")}>
          Don’t have a wallet?
        </button>
      </section>
    </main>
  );
}

function WalletPill({ go, onSupport }: { go: (to: string) => void; onSupport: () => void }) {
  const client = useClient<SolanaClient>();
  const connectedWallet = useConnectedWallet(client);
  const disconnect = useDisconnect(client);
  const [open, setOpen] = useState(false);
  const [workspace, setWorkspace] = useState<WalletWorkspace>(() => getActiveWorkspace());
  const walletAddress = connectedWallet?.account.address;
  useEffect(() => subscribeToWorkspaceUpdates(() => setWorkspace(getActiveWorkspace())), []);
  const copyAddress = async () => {
    setOpen(false);
    if (!walletAddress) return;
    await copyAndNotify(
      walletAddress,
      "Wallet address copied",
      `${walletAddress.slice(0, 4)}…${walletAddress.slice(-4)} is ready to paste.`,
    );
  };
  const shortAddress = walletAddress
    ? `${walletAddress.slice(0, 4)}...${walletAddress.slice(-4)}`
    : "Connect wallet";
  const logout = async () => {
    try {
      await disconnect.dispatch();
      go("/");
    } catch (error) {
      notify(
        "Could not disconnect wallet",
        error instanceof Error ? error.message : "Try again.",
        "error",
      );
    }
  };
  return (
    <div className="wallet-pill-wrap">
      <button
        className="wallet-pill"
        aria-label={walletAddress ? `Active wallet: ${workspace}` : "Connect wallet"}
        onClick={() => setOpen(!open)}
      >
        <i />
        {shortAddress}
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="dropdown">
          {walletAddress ? (
            <>
              <span className="workspace-current">Active wallet · {workspace}</span>
              <button onClick={copyAddress}>
                <Copy />
                Copy address
              </button>
              <button
                onClick={() => {
                  setOpen(false);
                  go("/connect");
                }}
              >
                <WalletCards />
                Switch wallet
              </button>
            </>
          ) : (
            <>
              <span className="workspace-current">No wallet connected</span>
              <button
                onClick={() => {
                  setOpen(false);
                  go("/connect");
                }}
              >
                <WalletCards />
                Connect wallet
              </button>
            </>
          )}
          <button
            onClick={() => {
              setOpen(false);
              onSupport();
            }}
          >
            <MessageCircle />
            Contact support
          </button>
          {walletAddress && (
            <button className="danger" onClick={logout}>
              <X />
              Disconnect & log out
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const appNav = [
  ["Home", "/app", Home],
  ["Gifts", "/app/gifts", Gift],
  ["Activity", "/app/activity", Clock3],
  ["Send", "/app/send", Send],
  ["Settings", "/app/settings", Settings],
] as const;

function AppShell({
  children,
  path,
  go,
  dark,
  setDark,
}: {
  children: ReactNode;
  path: string;
  go: (to: string) => void;
  dark: boolean;
  setDark: (v: boolean) => void;
}) {
  const client = useClient<SolanaClient>();
  const connectedWallet = useConnectedWallet(client);
  const disconnect = useDisconnect(client);
  const walletAddress = connectedWallet?.account.address;
  const [supportOpen, setSupportOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [supportEmail, setSupportEmail] = useState("");
  const [supportTopic, setSupportTopic] = useState("");
  const [supportMessage, setSupportMessage] = useState("");
  useEffect(() => {
    const openSupport = () => setSupportOpen(true);
    window.addEventListener("gifto:open-support", openSupport);
    return () => window.removeEventListener("gifto:open-support", openSupport);
  }, []);
  const sendSupport = () => {
    if (!supportMessage.trim()) return;
    setSupportOpen(false);
    setSupportEmail("");
    setSupportTopic("");
    setSupportMessage("");
    notify("Message sent", "The Gifto team will reply by email.");
  };
  const logout = async () => {
    try {
      await disconnect.dispatch();
      go("/");
    } catch (error) {
      notify(
        "Could not disconnect wallet",
        error instanceof Error ? error.message : "Try again.",
        "error",
      );
    }
  };
  return (
    <div className={`app-shell ${dark ? "dark" : ""}`}>
      <aside className="sidebar">
        <Logo onClick={() => go("/app")} />
        <div className="sidebar-content">
          <div className="side-wallet">
            <small>{walletAddress ? "CONNECTED WALLET" : "WALLET"}</small>
            <strong>
              {walletAddress
                ? `${walletAddress.slice(0, 4)}...${walletAddress.slice(-4)}`
                : "No wallet connected"}
            </strong>
          </div>
          <nav>
            {appNav.map(([label, to, Icon]) => (
              <button key={label} className={path === to ? "active" : ""} onClick={() => go(to)}>
                <Icon />
                <span>{label}</span>
              </button>
            ))}
          </nav>
        </div>
        <div className="side-profile-wrap">
          <button className="side-user" onClick={() => setProfileOpen(!profileOpen)}>
            <span className="avatar">{connectedWallet?.wallet.name[0] || "W"}</span>
            <span>
              <strong>{connectedWallet?.wallet.name || "Wallet"}</strong>
              <small>
                {walletAddress
                  ? `${walletAddress.slice(0, 4)}...${walletAddress.slice(-4)}`
                  : "Not connected"}
              </small>
            </span>
            <MoreHorizontal />
          </button>
          {profileOpen && (
            <div className="profile-menu">
              <button onClick={() => go("/app/settings")}>
                <Settings />
                Account settings
              </button>
              {walletAddress ? (
                <button
                  onClick={async () => {
                    setProfileOpen(false);
                    await copyAndNotify(walletAddress, "Wallet address copied");
                  }}
                >
                  <Copy />
                  Copy wallet address
                </button>
              ) : (
                <button
                  onClick={() => {
                    setProfileOpen(false);
                    go("/connect");
                  }}
                >
                  <WalletCards />
                  Connect wallet
                </button>
              )}
              <button onClick={() => setSupportOpen(true)}>
                <MessageCircle />
                Contact support
              </button>
              {walletAddress && (
                <button className="danger" onClick={logout}>
                  <X />
                  Disconnect & log out
                </button>
              )}
            </div>
          )}
        </div>
      </aside>
      <div className="app-main">
        <header className="app-topbar">
          <div>
            <span>Gifto / </span>
            <strong>{appNav.find(([, to]) => to === path)?.[0] || "Gifts"}</strong>
          </div>
          <div>
            <ThemeButton dark={dark} setDark={setDark} />
            <button
              className="icon-button"
              aria-label="View transfer activity"
              onClick={() => go("/app/activity")}
            >
              <Bell size={18} />
            </button>
            <WalletPill go={go} onSupport={() => setSupportOpen(true)} />
          </div>
        </header>
        <div className="page-content">{children}</div>
      </div>
      <nav className="bottom-tabs">
        {appNav.map(([label, to, Icon]) => (
          <button
            key={label}
            className={`${path === to ? "active" : ""} ${label === "Send" ? "send-tab" : ""}`}
            onClick={() => go(to)}
          >
            <Icon />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      {supportOpen && (
        <Modal
          title="How can we help?"
          eyebrow="GIFTO SUPPORT"
          onClose={() => setSupportOpen(false)}
          footer={
            <>
              <Button kind="ghost" onClick={() => setSupportOpen(false)}>
                Cancel
              </Button>
              <Button onClick={sendSupport} disabled={!supportMessage.trim()}>
                Send message
              </Button>
            </>
          }
        >
          <div className="support-form">
            <p>
              Tell us what happened. Include a gift reference if your question is about a payment.
            </p>
            <label>
              <span>Reply to</span>
              <input
                type="email"
                value={supportEmail}
                onChange={(event) => setSupportEmail(event.target.value)}
                placeholder="you@example.com"
              />
            </label>
            <label>
              <span>Topic</span>
              <select
                className="select-control"
                value={supportTopic}
                onChange={(event) => setSupportTopic(event.target.value)}
              >
                <option value="">Select a topic…</option>
                <option value="gift">A gift or payout</option>
                <option value="wallet">Wallet connection</option>
                <option value="account">My account</option>
                <option value="other">Something else</option>
              </select>
            </label>
            <label>
              <span>Message</span>
              <textarea
                value={supportMessage}
                onChange={(event) => setSupportMessage(event.target.value)}
                placeholder="Describe what you need help with…"
              />
            </label>
            <small>Our team will respond as soon as possible.</small>
          </div>
        </Modal>
      )}
    </div>
  );
}

function PageHeading({
  eyebrow,
  title,
  text,
  action,
}: {
  eyebrow: string;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        {text && <p>{text}</p>}
      </div>
      {action}
    </div>
  );
}

function StatCard({
  label,
  value,
  note,
  accent,
}: {
  label: string;
  value: string;
  note: string;
  accent?: boolean;
}) {
  return (
    <article className={`stat-card ${accent ? "accent" : ""}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{note}</small>
    </article>
  );
}

function getLiveTransferStatus(transfer: LiveWalletTransfer): string {
  if (transfer.status === "LOCKED" && Date.parse(transfer.expiresAt) <= Date.now())
    return "Expired";
  const labels: Record<LiveTransferStatus, string> = {
    PREPARING: "Preparing",
    LOCKED: "Locked",
    CLAIMING: "Claim processing",
    ESCROW_SETTLED: "Funds secured",
    PAYOUT_INITIATED: "Payout pending",
    PAYOUT_FAILED: "Payout failed",
    COMPLETED: "Paid out",
    CLAIMED: "Claimed",
    PAYOUT_PENDING: "Payout pending",
    PAID_OUT: "Paid out",
    EXPIRED: "Expired",
    REFUNDED: "Refunded",
    FAILED: "Failed",
  };
  return labels[transfer.status];
}

function formatTransferDate(value: string): string {
  return new Date(value).toLocaleString("en-GH", { dateStyle: "medium", timeStyle: "short" });
}

function getTransferEventLabel(status: LiveTransferStatus): string {
  const labels: Record<LiveTransferStatus, string> = {
    PREPARING: "Transfer prepared",
    LOCKED: "Escrow locked on Devnet",
    CLAIMING: "Recipient claim locked",
    ESCROW_SETTLED: "Escrow released to treasury",
    PAYOUT_INITIATED: "Off-ramp payout initiated",
    PAYOUT_FAILED: "Off-ramp payout failed",
    COMPLETED: "Off-ramp payout completed",
    CLAIMED: "Gift claim recorded",
    PAYOUT_PENDING: "Payout processing",
    PAID_OUT: "Payout completed",
    EXPIRED: "Escrow expired",
    REFUNDED: "Escrow refunded",
    FAILED: "Transfer failed",
  };
  return labels[status];
}

function LiveTransferRows({ rows, go }: { rows: LiveWalletTransfer[]; go: (to: string) => void }) {
  return (
    <div className="gift-table">
      <div className="table-head">
        <span>Gift</span>
        <span>Amount</span>
        <span>Status</span>
        <span>Date</span>
        <span />
      </div>
      {rows.map((transfer) => (
        <button
          className="gift-row"
          key={transfer.id}
          onClick={() => go(`/app/gifts/${transfer.id}`)}
        >
          <span className="recipient">
            <i className="avatar">G</i>
            <span>
              <strong>Gift transfer</strong>
              <small>{`${transfer.id.slice(0, 8)}…${transfer.id.slice(-4)}`}</small>
            </span>
          </span>
          <Money
            value={Number(transfer.amountGhs)}
            token={`${transfer.amountToken} ${transfer.asset}`}
          />
          <StatusChip status={getLiveTransferStatus(transfer)} />
          <span className="date-cell">{formatTransferDate(transfer.createdAt)}</span>
          <span className="row-actions">
            <ArrowRight size={16} />
          </span>
        </button>
      ))}
    </div>
  );
}

function getLiveActivityItems(
  transfers: LiveWalletTransfer[],
  feedback: LiveWalletFeedback[] = [],
) {
  const validTransfers = transfers.filter(
    (transfer) => transfer.status !== "PREPARING" || Boolean(transfer.transactionSignature),
  );
  const transferEvents = validTransfers.flatMap((transfer) =>
    transfer.statusEvents.map((event) => ({
      transferId: transfer.id,
      createdAt: event.createdAt,
      label: getTransferEventLabel(event.toStatus),
      detail: `${formatGhs(Number(transfer.amountGhs))} · ${transfer.asset}`,
      isFeedback: false as const,
      reaction: "",
      rating: 0,
      feedbackMessage: "",
    })),
  );
  const feedbackEvents = feedback
    .filter((entry) => validTransfers.some((transfer) => transfer.id === entry.transferId))
    .map((entry) => ({
      transferId: entry.transferId,
      createdAt: entry.updatedAt,
      label: entry.recipientName
        ? entry.message
          ? `${entry.recipientName} sent a thank-you`
          : `${entry.recipientName} left feedback`
        : entry.message
          ? "Recipient sent a thank-you"
          : "Recipient left feedback",
      detail: "",
      isFeedback: true as const,
      reaction: entry.reaction || "",
      rating: entry.rating || 0,
      feedbackMessage: entry.message || "",
    }));
  return [...transferEvents, ...feedbackEvents].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
}

function Dashboard({ go }: { go: (to: string) => void }) {
  const {
    walletAddress,
    balances,
    transfers,
    balanceError,
    transfersError,
    balancesLoading,
    transfersLoading,
    privateFeedback,
    feedbackLoaded,
    feedbackError,
    feedbackLoading,
    loadPrivateFeedback,
    refresh,
  } = useLiveWalletData();
  const confirmedTransfers = (transfers || []).filter((transfer) => transfer.transactionSignature);
  const activeEscrows = confirmedTransfers.filter(
    (transfer) =>
      ["LOCKED", "CLAIMING"].includes(transfer.status) &&
      Date.parse(transfer.expiresAt) > Date.now(),
  );
  const paidOutTransfers = confirmedTransfers.filter((transfer) =>
    ["COMPLETED", "PAID_OUT"].includes(transfer.status),
  );
  const totalGiftValue = confirmedTransfers.reduce(
    (total, transfer) => total + Number(transfer.amountGhs),
    0,
  );
  const activeEscrowValue = activeEscrows.reduce(
    (total, transfer) => total + Number(transfer.amountGhs),
    0,
  );
  const paidOutValue = paidOutTransfers.reduce(
    (total, transfer) => total + Number(transfer.amountGhs),
    0,
  );
  const latestEvents = getLiveActivityItems(transfers || [], privateFeedback).slice(0, 4);
  const transferSummary = transfersError
    ? "History unavailable"
    : transfersLoading
      ? "Loading transfers…"
      : !walletAddress
        ? "Connect wallet to load history"
        : `${confirmedTransfers.length} confirmed transfer${confirmedTransfers.length === 1 ? "" : "s"}`;
  const activeEscrowNote = !walletAddress
    ? "Connect wallet to load history"
    : transfersError
      ? "History unavailable"
      : transfersLoading
        ? "Loading transfers…"
        : `${activeEscrows.length} currently locked`;
  const payoutNote = !walletAddress
    ? "Connect wallet to load history"
    : transfersError
      ? "History unavailable"
      : transfersLoading
        ? "Loading transfers…"
        : `${paidOutTransfers.length} recorded payouts`;
  const uiTokens = (balances?.tokens || [])
    .filter((t) => isAssetUiEnabled(t.asset))
    .filter((t) => t.valueGhs !== null);
  return (
    <>
      <PageHeading
        eyebrow={new Date().toLocaleDateString("en-GH", {
          weekday: "long",
          day: "numeric",
          month: "long",
        })}
        title="Your Gifto dashboard"
        text={
          walletAddress
            ? "Live balances and confirmed transfers on Solana Devnet."
            : "Connect a wallet to load your balances and transfer history."
        }
        action={
          <Button onClick={() => go("/app/send")}>
            <Send size={16} />
            Send a gift
          </Button>
        }
      />
      <div className="stats-grid">
        <StatCard
          label="TOTAL GIFT VALUE"
          value={transfers ? formatGhs(totalGiftValue) : "GH¢0.00"}
          note={transferSummary}
        />
        <StatCard
          label="ACTIVE ESCROWS"
          value={transfers ? formatGhs(activeEscrowValue) : "GH¢0.00"}
          note={activeEscrowNote}
        />
        <StatCard
          label="PAID OUT"
          value={transfers ? formatGhs(paidOutValue) : "GH¢0.00"}
          note={payoutNote}
          accent
        />
      </div>
      <div className="dashboard-grid">
        <section className="panel token-panel">
          <div className="panel-title">
            <div>
              <span className="eyebrow">YOUR FUNDS · DEVNET</span>
              <h2>Wallet balance</h2>
            </div>
            {walletAddress && (
              <button
                onClick={async () => await copyAndNotify(walletAddress, "Wallet address copied")}
              >
                <Copy size={16} />
                {walletAddress.slice(0, 4)}...{walletAddress.slice(-4)}
              </button>
            )}
          </div>
          <div className="wallet-total">
            {balances && (
              <>
                {uiTokens.length > 0 ? (
                  <Money
                    value={uiTokens.reduce((sum, t) => sum + Number(t.valueGhs!), 0)}
                    token="live portfolio value"
                    large
                  />
                ) : (
                  <strong>Market value unavailable</strong>
                )}
                <small>
                  {uiTokens.length > 0
                    ? `${uiTokens.length} assets read from Solana Devnet${
                        balances.unpricedAssets &&
                        balances.unpricedAssets.filter((u) => isAssetUiEnabled(u as GiftAsset))
                          .length > 0
                          ? ` · CoinGecko price unavailable for ${balances.unpricedAssets.filter((u) => isAssetUiEnabled(u as GiftAsset)).join(", ")}`
                          : ""
                      }`
                    : walletAddress
                      ? "No demo balances are shown"
                      : "Connect a wallet to load on-chain balances"}
                </small>
              </>
            )}
          </div>
          {balanceError && (
            <div className="warning" role="alert">
              <ShieldCheck />
              <div>
                <strong>Wallet balances unavailable</strong>
                <p>{balanceError}</p>
                <button className="text-link" onClick={refresh}>
                  Retry
                </button>
              </div>
            </div>
          )}
          {balances && balances.pricingError && (
            <p className="inline-warning" role="status">
              {balances.pricingError}
            </p>
          )}
          {balances &&
            balances.unpricedAssets &&
            balances.unpricedAssets.length > 0 &&
            !balances.pricingError && (
              <p className="inline-warning" role="status">
                Live CoinGecko price unavailable for: {balances.unpricedAssets.join(", ")}.
              </p>
            )}
          {balances && (
            <div className="token-list">
              {balances.tokens
                .filter((t) => isAssetUiEnabled(t.asset))
                .map((token) => (
                  <div className="token-row" key={token.asset}>
                    <span className={`token-logo ${token.asset.toLowerCase()}`}>
                      {token.asset[0]}
                    </span>
                    <span>
                      <strong>{token.asset}</strong>
                      <small>
                        {token.priceGhs
                          ? `${token.name} · GH¢${Number(token.priceGhs).toLocaleString("en-GH", { maximumFractionDigits: 2 })}`
                          : token.name}
                      </small>
                    </span>
                    <span>
                      <strong>{token.balance}</strong>
                      <small>
                        {token.valueGhs === null
                          ? "Live price unavailable"
                          : formatGhs(Number(token.valueGhs))}
                      </small>
                    </span>
                  </div>
                ))}
            </div>
          )}
          {!walletAddress && (
            <EmptyState
              title="Connect a wallet"
              text="Your actual Solana balances will appear here after connecting."
              action={<Button onClick={() => go("/connect")}>Connect wallet</Button>}
            />
          )}
          <a
            className="attribution-link"
            href="https://www.coingecko.com/en/api?utm_source=gifto&utm_medium=referral"
            target="_blank"
            rel="noopener noreferrer"
          >
            <img src="/coingecko.svg" alt="CoinGecko" className="coingecko-logo-xs" />
            <span>Live GHS valuations by CoinGecko API</span>
          </a>
        </section>
        <section className="panel activity-panel">
          <div className="panel-title">
            <div>
              <span className="eyebrow">RECENT UPDATES</span>
              <h2>Activity</h2>
            </div>
            <button onClick={() => go("/app/activity")}>
              View all <ArrowRight size={14} />
            </button>
          </div>
          {walletAddress && (
            <div className="activity-toolbar">
              <Button kind="secondary" onClick={loadPrivateFeedback} disabled={feedbackLoading}>
                <ShieldCheck size={14} />
                {feedbackLoading
                  ? "Verifying wallet…"
                  : feedbackLoaded
                    ? "Refresh feedback"
                    : "Unlock recipient feedback"}
              </Button>
            </div>
          )}
          {feedbackError && (
            <p className="inline-warning" role="alert">
              {feedbackError}
            </p>
          )}
          {feedbackLoaded && privateFeedback.length === 0 && (
            <p className="inline-warning">No recipient feedback yet.</p>
          )}
          {transfersError && (
            <p className="inline-warning" role="alert">
              {transfersError}
            </p>
          )}
          {transfersLoading && (
            <p className="inline-warning" role="status">
              Loading transfer activity…
            </p>
          )}
          {!transfersLoading &&
            !transfersError &&
            latestEvents.map((event, idx) => (
              <div className="activity-row" key={`${event.transferId}-${event.createdAt}-${idx}`}>
                <span className="activity-icon">
                  {event.isFeedback && event.reaction ? event.reaction : <Gift />}
                </span>
                <div>
                  <strong>{event.label}</strong>
                  {event.isFeedback ? (
                    <div className="feedback-entry">
                      {(event.rating > 0 || event.reaction) && (
                        <span className="feedback-meta">
                          {event.reaction ? `${event.reaction} ` : ""}
                          {event.rating > 0 ? `${event.rating}/5` : ""}
                        </span>
                      )}
                      {event.feedbackMessage && <p className="feedback-quote">“{event.feedbackMessage}”</p>}
                      <small>{formatTransferDate(event.createdAt)}</small>
                    </div>
                  ) : (
                    <small>
                      {event.detail ? `${event.detail} · ` : ""}
                      {formatTransferDate(event.createdAt)}
                    </small>
                  )}
                </div>
              </div>
            ))}
          {!walletAddress && (
            <p className="inline-warning">Connect a wallet to load transfer activity.</p>
          )}
          {!transfersLoading && !transfersError && walletAddress && latestEvents.length === 0 && (
            <p className="inline-warning">No transfer activity recorded for this wallet.</p>
          )}
          <div className="delivery-card">
            <strong>
              {transfersLoading
                ? "Loading payout history…"
                : transfersError
                  ? "Payout history unavailable"
                  : !walletAddress
                    ? "Connect a wallet"
                    : `${paidOutTransfers.length} payouts recorded`}
            </strong>
            <small>
              {transfersError
                ? "Transfer history could not be loaded."
                : !walletAddress
                  ? "Connect your wallet to view payout history."
                  : "Payout statuses are synchronized from the off-ramp provider."}
            </small>
          </div>
        </section>
      </div>
      <section className="panel recent-panel">
        <div className="panel-title">
          <div>
            <span className="eyebrow">LATEST · DEVNET</span>
            <h2>Recent transfers</h2>
          </div>
          <button onClick={() => go("/app/gifts")}>
            View all <ArrowRight size={16} />
          </button>
        </div>
        {transfersError && (
          <p className="inline-warning" role="alert">
            {transfersError}
          </p>
        )}
        {transfersLoading && (
          <p className="inline-warning" role="status">
            Loading transfers…
          </p>
        )}
        {!walletAddress && (
          <EmptyState
            title="Connect a wallet"
            text="Your confirmed transfers will appear here."
            action={<Button onClick={() => go("/connect")}>Connect wallet</Button>}
          />
        )}
        {walletAddress && !transfersLoading && !transfersError && transfers?.length === 0 && (
          <EmptyState
            title="No transfers yet"
            text="Confirmed Devnet transfers from this wallet will appear here."
            action={<Button onClick={() => go("/app/send")}>Send a gift</Button>}
          />
        )}
        {walletAddress &&
          !transfersLoading &&
          !transfersError &&
          transfers &&
          transfers.length > 0 && <LiveTransferRows rows={transfers.slice(0, 5)} go={go} />}
      </section>
    </>
  );
}

function ActivityPage({ go }: { go: (to: string) => void }) {
  const {
    walletAddress,
    transfers,
    transfersError,
    transfersLoading,
    privateFeedback,
    feedbackLoaded,
    feedbackError,
    feedbackLoading,
    loadPrivateFeedback,
    refresh,
  } = useLiveWalletData();
  const [activityPage, setActivityPage] = useState(1);
  const events = getLiveActivityItems(transfers || [], privateFeedback);
  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(events.length / pageSize));
  const safePage = Math.min(activityPage, totalPages);
  const pagedEvents = events.slice((safePage - 1) * pageSize, safePage * pageSize);
  return (
    <>
      <section className="panel activity-feed event-feed">
        <div className="panel-title">
          <div>
            <span className="eyebrow">GIFT ACTIVITY</span>
            <h2>Transfers and feedback</h2>
          </div>
          <div className="panel-title-actions">
            {walletAddress && (
              <Button kind="secondary" onClick={loadPrivateFeedback} disabled={feedbackLoading}>
                <ShieldCheck size={14} />
                {feedbackLoading
                  ? "Verifying wallet…"
                  : feedbackLoaded
                    ? "Refresh feedback"
                    : "Unlock recipient feedback"}
              </Button>
            )}
            <Button kind="secondary" onClick={refresh}>
              <RefreshCw size={14} />
              Refresh transfers
            </Button>
          </div>
        </div>
        {feedbackError && (
          <p className="inline-warning" role="alert">
            {feedbackError}
          </p>
        )}
        {feedbackLoaded && privateFeedback.length === 0 && (
          <p className="inline-warning">No recipient feedback yet.</p>
        )}
        {!walletAddress && (
          <EmptyState
            title="Connect a wallet"
            text="Live transfer events are linked to your connected wallet."
            action={<Button onClick={() => go("/connect")}>Connect wallet</Button>}
          />
        )}
        {transfersLoading && (
          <p className="inline-warning" role="status">
            Loading on-chain activity…
          </p>
        )}
        {transfersError && (
          <p className="inline-warning" role="alert">
            {transfersError}
          </p>
        )}
        {!transfersLoading && !transfersError && walletAddress && events.length === 0 && (
          <EmptyState
            title="No activity yet"
            text="Confirmed transfer events from this wallet will appear here."
          />
        )}
        {!transfersLoading &&
          !transfersError &&
          pagedEvents.map((event, idx) => (
            <button
              className="activity-row"
              key={`${event.transferId}-${event.createdAt}-${idx}`}
              onClick={() => go(`/app/gifts/${event.transferId}`)}
            >
              <span className="activity-icon">
                {event.isFeedback && event.reaction ? event.reaction : <Gift />}
              </span>
              <span>
                <strong>{event.label}</strong>
                {event.isFeedback ? (
                  <span className="feedback-entry">
                    {(event.rating > 0 || event.reaction) && (
                      <span className="feedback-meta">
                        {event.reaction ? `${event.reaction} ` : ""}
                        {event.rating > 0 ? `${event.rating}/5` : ""}
                      </span>
                    )}
                    {event.feedbackMessage && (
                      <span className="feedback-quote">“{event.feedbackMessage}”</span>
                    )}
                    <small>{formatTransferDate(event.createdAt)}</small>
                  </span>
                ) : (
                  <small>
                    {formatTransferDate(event.createdAt)}
                    {event.detail ? ` · ${event.detail}` : ""}
                  </small>
                )}
              </span>
              <ArrowRight size={16} />
            </button>
          ))}
        {!transfersLoading && !transfersError && events.length > pageSize && (
          <div className="pagination-bar">
            <Button
              kind="secondary"
              disabled={safePage <= 1}
              onClick={() => setActivityPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <span>
              Page {safePage} of {totalPages}
            </span>
            <Button
              kind="secondary"
              disabled={safePage >= totalPages}
              onClick={() => setActivityPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </Button>
          </div>
        )}
      </section>
    </>
  );
}

function Stepper({ current }: { current: number }) {
  return (
    <div className="stepper">
      {["What", "Rules", "Review"].map((s, i) => (
        <div className={i + 1 <= current ? "active" : ""} key={s}>
          <span>{i + 1 < current ? <Check size={14} /> : i + 1}</span>
          <strong>{s}</strong>
          {i < 2 && <i />}
        </div>
      ))}
    </div>
  );
}

function SendLayout({
  step,
  title,
  text,
  children,
}: {
  step: number;
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <div className="send-flow">
      <div className="send-card">
        <div className="send-card-head">
          <span className="eyebrow">{`CREATE A GIFT · STEP ${step} OF 3`}</span>
          <h1>{title}</h1>
          <p>{text}</p>
        </div>
        <Stepper current={step} />
        <div className="form-panel">{children}</div>
      </div>
    </div>
  );
}

function SendWhat({
  go,
  draft,
  onDraftChange,
}: {
  go: (to: string) => void;
  draft: MockGiftDraft;
  onDraftChange: (patch: Partial<MockGiftDraft>) => void;
}) {
  const { walletAddress, balances, balancesLoading } = useLiveWalletData();
  const selected = supportedGiftAssets.includes(draft.token as GiftAsset)
    ? draft.token
    : supportedGiftAssets[0];
  const [amountInput, setAmountInput] = useState(() => (draft.amount > 0 ? String(draft.amount) : ""));
  const updateAmount = (value: string) => {
    const normalized = normalizeAmountInput(value);
    setAmountInput(normalized);
    onDraftChange({ amount: normalized ? Number(normalized) : 0 });
  };
  const balanceByAsset = new Map((balances?.tokens || []).map((token) => [token.asset, token]));
  return (
    <SendLayout
      step={1}
      title="What would you like to send?"
      text="Start with the gift. We’ll handle the details."
    >
      <label className="field-label">Pay with</label>
      <div className="token-picker">
        {supportedGiftAssets.map((asset) => {
          const liveToken = balanceByAsset.get(asset);
          const detail = !walletAddress
            ? "Connect wallet to fund"
            : balancesLoading
              ? "Loading balance…"
              : liveToken
                ? `${liveToken.balance} ${asset}${liveToken.valueGhs !== null ? ` · ${formatGhs(Number(liveToken.valueGhs))}` : ""}`
                : "Solana Devnet asset";
          return (
            <button
              className={selected === asset ? "selected" : ""}
              onClick={() => onDraftChange({ token: asset })}
              key={asset}
            >
              <span className={`token-logo ${asset.toLowerCase()}`}>{asset[0]}</span>
              <span>
                <strong>{asset}</strong>
                <small>{detail}</small>
              </span>
              <Check />
            </button>
          );
        })}
        <a
          className="token-picker-card coingecko-card"
          href="https://www.coingecko.com/en/api?utm_source=gifto&utm_medium=referral"
          target="_blank"
          rel="noopener noreferrer"
        >
          <span className="token-logo coingecko">
            <img src="/coingecko.svg" alt="CoinGecko" className="coingecko-logo-sm" />
          </span>
          <span>
            <strong>CoinGecko API</strong>
            <small>Live GHS rates · Visit</small>
          </span>
          <ArrowRight size={14} />
        </a>
      </div>
      <label className="field-label">Gift amount</label>
      <div className="big-input">
        <span>GH¢</span>
        <input
          type="text"
          inputMode="decimal"
          aria-label="Gift amount in Ghana cedis"
          placeholder="0.00"
          required
          value={amountInput}
          onChange={(event) => updateAmount(event.target.value)}
        />
        <small>Live quote at review</small>
      </div>
      <div className="field-grid">
        <label>
          <span>Who is it for?</span>
          <input
            placeholder="e.g. Ama"
            required
            value={draft.recipient}
            onChange={(event) => onDraftChange({ recipient: event.target.value })}
          />
        </label>
        <label>
          <span>
            Message <em>Optional</em>
          </span>
          <textarea
            placeholder="Write a short note…"
            value={draft.message}
            onChange={(event) => onDraftChange({ message: event.target.value })}
          />
        </label>
      </div>
      <div className="send-summary">
        <div>
          <small>GIFT VALUE</small>
          <strong>GH¢{draft.amount.toFixed(2)}</strong>
        </div>
        <span>{selected} · live amount shown at review</span>
      </div>
      <div className="form-actions">
        <Button kind="ghost" onClick={() => go("/app")}>
          Cancel
        </Button>
        <Button
          disabled={!draft.recipient.trim() || draft.amount <= 0}
          onClick={() => go("/app/send/rules")}
        >
          Continue <ArrowRight />
        </Button>
      </div>
    </SendLayout>
  );
}

function SendRules({
  go,
  draft,
  onDraftChange,
}: {
  go: (to: string) => void;
  draft: MockGiftDraft;
  onDraftChange: (patch: Partial<MockGiftDraft>) => void;
}) {
  useEffect(() => {
    if (draft.pinProtected && !/^\d{4}$/.test(draft.pinCode)) {
      try {
        onDraftChange({ pinCode: generateGiftPinCode() });
      } catch {
        // Ignore if crypto is unavailable in non-browser contexts
      }
    }
  }, [draft.pinProtected, draft.pinCode]);

  const togglePinProtection = () => {
    if (draft.pinProtected) {
      onDraftChange({ pinProtected: false, pinCode: "" });
      return;
    }
    try {
      onDraftChange({ pinProtected: true, pinCode: generateGiftPinCode() });
    } catch (error) {
      notify(
        "Could not generate a PIN",
        error instanceof Error ? error.message : "Try again.",
        "error",
      );
    }
  };
  const randomizePin = () => {
    try {
      onDraftChange({ pinCode: generateGiftPinCode(draft.pinCode) });
      notify("New gift PIN generated", "Share the PIN separately from the gift link.", "info");
    } catch (error) {
      notify(
        "Could not generate a PIN",
        error instanceof Error ? error.message : "Try again.",
        "error",
      );
    }
  };
  return (
    <SendLayout
      step={2}
      title="Set the gift rules"
      text="A little control, without extra complexity."
    >
      <div className="setting-row">
        <div className="setting-icon">
          <ShieldCheck />
        </div>
        <div>
          <strong>Protect with a PIN</strong>
          <p>{draft.recipient || "The recipient"} will need a 4-digit code before receiving.</p>
        </div>
        <button
          aria-label="Protect with a PIN"
          aria-pressed={draft.pinProtected}
          className={`toggle ${draft.pinProtected ? "on" : ""}`}
          onClick={togglePinProtection}
        >
          <i />
        </button>
      </div>
      {draft.pinProtected && (
        <div className="pin-preview">
          <div>
            <span>Gift PIN</span>
            <small>Share separately from the private link.</small>
          </div>
          <strong aria-label="Gift PIN">{draft.pinCode}</strong>
          <Button kind="secondary" className="pin-randomize" onClick={randomizePin}>
            <RefreshCw size={14} />
            Randomize
          </Button>
        </div>
      )}
      <fieldset>
        <legend>Gift expires after</legend>{" "}
        <div className="segmented">
          {mockExpiryOptions.map((v) => (
            <button
              className={draft.expiry === v ? "selected" : ""}
              key={v}
              onClick={() => onDraftChange({ expiry: v })}
            >
              {v}
            </button>
          ))}
        </div>
        <small>
          You can reclaim the money if {draft.recipient || "the recipient"} does not receive it.
        </small>
      </fieldset>
      <fieldset>
        <legend>Who pays the fees?</legend>
        <div className="choice-grid">
          {[
            ["sender", "I’ll pay", `${draft.recipient || "They"} receives the full amount`],
            ["gift", "Deduct from gift", `Fees come from the GH¢${draft.amount}`],
          ].map(([payer, label, detail]) => (
            <button
              className={draft.feePayer === payer ? "selected" : ""}
              key={payer}
              onClick={() => onDraftChange({ feePayer: payer as MockGiftDraft["feePayer"] })}
            >
              <span className="radio">
                <i />
              </span>
              <span>
                <strong>{label}</strong>
                <small>{detail}</small>
              </span>
            </button>
          ))}
        </div>
      </fieldset>
      <div className="form-actions">
        <Button kind="ghost" onClick={() => go("/app/send")}>
          Back
        </Button>
        <Button onClick={() => go("/app/send/review")}>
          Review gift <ArrowRight />
        </Button>
      </div>
    </SendLayout>
  );
}

function SendReview({
  go,
  draft,
  senderName,
  onCreate,
}: {
  go: (to: string) => void;
  draft: MockGiftDraft;
  senderName: string;
  onCreate: (prepared: PreparedTransfer, confirmed: ConfirmedTransfer, quote: LiveQuote) => void;
}) {
  const client = useClient<SolanaClient>();
  const connectedWallet = useConnectedWallet(client);
  const walletAddress = connectedWallet?.account.address;
  const { balances } = useLiveWalletData();
  const asset =
    draft.token === "SOL" || draft.token === "USDC" || draft.token === "PYTH"
      ? isAssetUiEnabled(draft.token)
        ? (draft.token as GiftAsset)
        : null
      : null;
  const [liveQuote, setLiveQuote] = useState<LiveQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [quoteMissing, setQuoteMissing] = useState<string[]>([]);
  const [quoteRefresh, setQuoteRefresh] = useState(0);
  const [signing, setSigning] = useState(false);
  const [signingStage, setSigningStage] = useState("");
  const [actionError, setActionError] = useState("");
  const [preparedTransfer, setPreparedTransfer] = useState<PreparedTransfer | null>(null);
  const [preparedQuote, setPreparedQuote] = useState<LiveQuote | null>(null);
  const [pendingSignature, setPendingSignature] = useState("");
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!walletAddress || !asset || draft.amount <= 0) {
      setLiveQuote(null);
      setQuoteError(
        !walletAddress
          ? "Connect a Solana wallet to request a live quote."
          : "Enter a valid gift amount.",
      );
      setQuoteMissing([]);
      return;
    }
    let active = true;
    setQuoteLoading(true);
    setLiveQuote(null);
    setQuoteError("");
    setQuoteMissing([]);
    createLiveQuote({ senderWallet: walletAddress, asset, amountGhs: draft.amount })
      .then((quote) => {
        if (active) setLiveQuote(quote);
      })
      .catch((error: unknown) => {
        if (active) {
          setQuoteError(error instanceof Error ? error.message : "Could not load a live quote.");
          setQuoteMissing(error instanceof GiftoApiError ? error.missing : []);
        }
      })
      .finally(() => {
        if (active) setQuoteLoading(false);
      });
    return () => {
      active = false;
    };
  }, [walletAddress, asset, draft.amount, quoteRefresh]);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(interval);
  }, []);

  const quoteSecondsRemaining = liveQuote
    ? Math.max(0, Math.ceil((Date.parse(liveQuote.expiresAt) - now) / 1_000))
    : 0;
  const quoteIsCurrent = Boolean(liveQuote && quoteSecondsRemaining > 0);
  const refreshQuote = () => setQuoteRefresh((current) => current + 1);
  const matchingToken = balances?.tokens.find((t) => t.asset === asset);
  const requiredTokenAmount = liveQuote
    ? Number(liveQuote.amountToken) + (asset === "SOL" ? 0.002 : 0)
    : 0;
  const hasInsufficientBalance = Boolean(
    liveQuote && matchingToken && Number(matchingToken.balance) < requiredTokenAmount,
  );
  useEffect(() => {
    if (hasInsufficientBalance && matchingToken && liveQuote) {
      notify(
        "Insufficient wallet balance",
        `Your wallet balance (${matchingToken.balance} ${asset}) is not enough for this gift (${liveQuote.amountToken} ${asset}). Fund your wallet or switch to another asset or wallet.`,
        "error",
      );
    }
  }, [hasInsufficientBalance, matchingToken?.balance, liveQuote?.amountToken, asset]);

  const sign = async () => {
    if (!connectedWallet?.signer || !walletAddress || !asset) {
      setActionError("Connect a signing-capable Solana wallet before continuing.");
      return;
    }
    if (!senderName.trim()) {
      setActionError("Enter your name before creating a gift.");
      return;
    }
    if (preparedTransfer && pendingSignature) {
      setSigning(true);
      setSigningStage("Confirming on Devnet…");
      setActionError("");
      try {
        const confirmed = await confirmLiveTransfer(preparedTransfer.transferId, pendingSignature);
        if (!preparedQuote)
          throw new Error("The transfer quote is unavailable; return to review before retrying.");
        onCreate(preparedTransfer, confirmed, preparedQuote);
        go(`/app/send/done/${confirmed.transferId}`);
      } catch (error) {
        setActionError(describeSignError(error));
      } finally {
        setSigning(false);
        setSigningStage("");
      }
      return;
    }
    const quoteForPrepare = liveQuote;
    if (!preparedTransfer && (!quoteIsCurrent || !quoteForPrepare)) {
      setActionError("The live quote has expired. Wait for a new quote before signing.");
      return;
    }
    const quoteForTransfer = preparedTransfer ? preparedQuote : quoteForPrepare;
    if (!quoteForTransfer) {
      setActionError("The transfer quote is unavailable; return to review before retrying.");
      return;
    }

    setSigning(true);
    setSigningStage("Preparing escrow…");
    setActionError("");
    try {
      const prepared =
        preparedTransfer ||
        (await prepareLiveTransfer({
          quoteId: quoteForPrepare!.id,
          senderWallet: walletAddress,
          senderName,
          recipientName: draft.recipient.trim(),
          message: draft.message,
          expiry: draft.expiry,
          pinProtected: draft.pinProtected,
          ...(draft.pinProtected ? { pinCode: draft.pinCode } : {}),
        }));
      setPreparedTransfer(prepared);
      if (!preparedTransfer) setPreparedQuote(quoteForPrepare!);
      const instruction: Instruction = {
        programAddress: address(prepared.instruction.programAddress),
        accounts: prepared.instruction.accounts.map((account) => ({
          address: address(account.address),
          role: account.role,
        })),
        data: Uint8Array.from(window.atob(prepared.instruction.data), (character) =>
          character.charCodeAt(0),
        ),
      };
      setSigningStage("Approve in wallet…");
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30_000);
      try {
        const sent = await client.sendTransaction([instruction], {
          abortSignal: controller.signal,
        });
        clearTimeout(timeoutId);
        const signature = sent.context.signature;
        setPendingSignature(signature);
        setSigningStage("Confirming on Devnet…");
        const confirmed = await confirmLiveTransfer(prepared.transferId, signature);
        onCreate(prepared, confirmed, quoteForTransfer);
        go(`/app/send/done/${confirmed.transferId}`);
      } catch (error) {
        clearTimeout(timeoutId);
        if (error instanceof Error && error.name === "AbortError") {
          setActionError("Transaction timed out. The wallet call took too long; please try again.");
          setSigningStage("");
        } else {
          setActionError(describeSignError(error));
          setSigningStage("");
        }
      }
    } catch (error) {
      setActionError(describeSignError(error));
    } finally {
      setSigning(false);
    }
  };

  return (
    <SendLayout
      step={3}
      title="One last look"
      text="Review the live conversion and approve the Devnet escrow in your wallet."
    >
      <div className="quote-card">
        <span className="live-dot">
          <i />
          {quoteLoading
            ? "Loading live price…"
            : quoteIsCurrent
              ? `Rate live · ${quoteSecondsRemaining}s`
              : "Live quote unavailable"}
        </span>
        <div className="coingecko-badge">
          <a
            href="https://www.coingecko.com/en/api?utm_source=gifto&utm_medium=referral"
            target="_blank"
            rel="noopener noreferrer"
          >
            Price data by CoinGecko
          </a>
        </div>
        <small>GIFT VALUE · GH¢</small>
        <Money
          value={draft.amount.toFixed(2)}
          token={liveQuote ? `${liveQuote.amountToken} ${draft.token}` : draft.token}
          large
        />
        <div className="receipt-lines">
          <span>
            <label>Gift value</label>
            <strong>GH¢{draft.amount.toFixed(2)}</strong>
          </span>
          <span>
            <label>Live rate</label>
            <strong>
              {liveQuote
                ? `GH¢${Number(liveQuote.tokenPriceGhs).toLocaleString("en-GH")} / ${draft.token}`
                : "Unavailable"}
            </strong>
            <span className="rate-source">FX rate by CoinGecko</span>
          </span>
          <span className="total">
            <label>Locked in escrow</label>
            <strong>
              {liveQuote ? `${liveQuote.amountToken} ${draft.token}` : "Pending quote"}
            </strong>
          </span>
          <span>
            <label>Escrow expiry</label>
            <strong>{draft.expiry}</strong>
          </span>
        </div>
      </div>
      <div className="review-grid">
        <div className="verdict">
          <div>
            <strong>{walletAddress ? "Wallet connected" : "Connect a wallet"}</strong>
            <p>
              {walletAddress
                ? `${walletAddress.slice(0, 4)}…${walletAddress.slice(-4)}`
                : "A wallet signature is required to lock funds."}
            </p>
          </div>
        </div>
        <div className="tip">
          <ShieldCheck />
          <div>
            <strong>Devnet escrow</strong>
            <p>Your approved gift amount is held by the program until claim or expiry.</p>
          </div>
        </div>
      </div>
      <div className="timing-hint">
        <Clock3 />
        <span>
          <strong>Important</strong> This Devnet flow locks tokens only. It does not initiate a
          mobile-money payout or charge service and delivery fees.
        </span>
      </div>
      {(quoteError || actionError) && (
        <div className="warning danger-warning">
          <ShieldCheck />
          <div>
            <strong>{actionError ? "Transaction not completed" : "Live quote unavailable"}</strong>
            <p>{actionError || quoteError}</p>
            {quoteMissing.length > 0 && <small>Configure: {quoteMissing.join(", ")}</small>}
            {quoteError && !actionError && (
              <button className="text-link" onClick={refreshQuote}>
                Refresh live quote
              </button>
            )}
          </div>
        </div>
      )}
      {!quoteIsCurrent && liveQuote && (
        <div className="warning danger-warning">
          <Clock3 />
          <div>
            <strong>Quote expired</strong>
            <p>Refresh the price before approving this transaction.</p>
            <button className="text-link" onClick={refreshQuote}>
              Refresh live quote
            </button>
          </div>
        </div>
      )}
      <div className="form-actions">
        <Button kind="ghost" onClick={() => go("/app/send/rules")}>
          Back
        </Button>
        <Button
          disabled={
            signing ||
            quoteLoading ||
            hasInsufficientBalance ||
            (!pendingSignature && !preparedTransfer && !quoteIsCurrent) ||
            !connectedWallet?.signer
          }
          onClick={() => void sign()}
        >
          {signing ? (
            <>
              <span className="spinner" />
              {signingStage || "Processing…"}
            </>
          ) : pendingSignature ? (
            <>
              Confirm escrow <ArrowRight />
            </>
          ) : (
            <>
              Sign and lock gift <ArrowRight />
            </>
          )}
        </Button>
      </div>
    </SendLayout>
  );
}

function LinkReady({
  go,
  draft,
  transfer,
  onSendAnother,
}: {
  go: (to: string) => void;
  draft: MockGiftDraft;
  transfer: PreparedTransfer | null;
  onSendAnother: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const giftUrl = draft.claimToken ? `${window.location.origin}/claim/${draft.claimToken}` : "";
  if (!draft.created || !giftUrl) {
    return (
      <EmptyState
        title="Gift link unavailable"
        text="This transfer has not been confirmed on Devnet."
        action={<Button onClick={() => go("/app/send/review")}>Return to review</Button>}
      />
    );
  }
  return (
    <div className="success-page">
      <div className="success-icon">
        <Check />
      </div>
      <span className="eyebrow">GIFT CREATED · DEVNET</span>
      <h1>Your link is ready.</h1>
      <p>
        {draft.recipient}’s GH¢{draft.amount.toFixed(2)} is locked and waiting.
      </p>
      <div className="ready-grid">
        <div className="share-card">
          <label>PRIVATE GIFT LINK</label>
          <div className="link-field">
            <a href={giftUrl}>{giftUrl}</a>
            <button
              onClick={async () =>
                setCopied(
                  await copyAndNotify(
                    giftUrl,
                    "Gift link copied",
                    `Ready to share with ${draft.recipient}.`,
                  ),
                )
              }
            >
              <Copy />
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <Button
            className="full whatsapp"
            onClick={() =>
              shareOnWhatsApp(
                buildWhatsAppShareText({
                  recipient: draft.recipient,
                  message: draft.message,
                  link: giftUrl,
                }),
              )
            }
          >
            <MessageCircle />
            Share on WhatsApp
          </Button>
          {draft.pinProtected && (
            <div className="pin-reminder">
              <ShieldCheck />
              <span>
                <strong>PIN: {transfer?.pinCode || "Shown only once"}</strong>
                <small>
                  {transfer?.pinCode
                    ? "Share this separately from the private link. Save it now; it cannot be retrieved again."
                    : "The PIN was returned only at creation and is not stored for recovery."}
                </small>
              </span>
              {transfer?.pinCode && (
                <button
                  aria-label="Copy gift PIN"
                  onClick={() =>
                    void copyAndNotify(
                      transfer.pinCode!,
                      "Gift PIN copied",
                      "Send the PIN separately from the gift link.",
                    )
                  }
                >
                  <Copy />
                </button>
              )}
            </div>
          )}
        </div>
        <div className="qr-card">
          <div className="gift-qr">
            <QRCodeCanvas id="gifto-gift-qr" value={giftUrl} size={200} level="M" includeMargin />
          </div>
          <strong>Scan to open gift</strong>
          <small>The link expires in {draft.expiry}.</small>
          <Button kind="secondary" className="full" onClick={() => downloadGiftQr(draft.id)}>
            Download QR code
          </Button>
        </div>
      </div>
      <div className="button-row center">
        <Button onClick={() => go(`/app/gifts/${draft.id}`)}>View gift</Button>
        <Button kind="secondary" onClick={onSendAnother}>
          Send another
        </Button>
      </div>
    </div>
  );
}

function GiftsPage({ go }: { go: (to: string) => void }) {
  const { walletAddress, transfers, transfersError, transfersLoading, refresh } =
    useLiveWalletData();
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const filters = [
    "All",
    "Locked",
    "Claimed",
    "Payout pending",
    "Paid out",
    "Expired",
    "Refunded",
    "Failed",
  ];
  const validTransfers = (transfers || []).filter(
    (transfer) => transfer.status !== "PREPARING" || Boolean(transfer.transactionSignature),
  );
  const filtered = validTransfers.filter((transfer) => {
    const matchesStatus = filter === "All" || getLiveTransferStatus(transfer) === filter;
    const matchesSearch = `${transfer.id} ${transfer.asset}`
      .toLowerCase()
      .includes(search.toLowerCase());
    return matchesStatus && matchesSearch;
  });
  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedTransfers = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  return (
    <>
      <PageHeading
        eyebrow="YOUR TRANSFERS · DEVNET"
        title="Your transfers, in one place."
        text="Only transfers recorded for your connected wallet are shown."
        action={
          <Button onClick={() => go("/app/send")}>
            <Send />
            Send a gift
          </Button>
        }
      />
      <section className="panel gifts-panel">
        <div className="filters">
          <div className="filter-chips">
            {filters.map((value) => (
              <button
                className={filter === value ? "active" : ""}
                onClick={() => setFilter(value)}
                key={value}
              >
                {value}
              </button>
            ))}
          </div>
          <label className="search-box">
            <Search />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by transfer ID or token"
            />
          </label>
        </div>
        <div className="gifts-toolbar">
          <Button kind="secondary" onClick={refresh}>
            <RefreshCw size={14} />
            Refresh transfers
          </Button>
        </div>
        {!walletAddress && (
          <EmptyState
            title="Connect a wallet"
            text="Your live transfer history is linked to your wallet."
            action={<Button onClick={() => go("/connect")}>Connect wallet</Button>}
          />
        )}
        {transfersLoading && (
          <p className="inline-warning" role="status">
            Loading transfers…
          </p>
        )}
        {transfersError && (
          <p className="inline-warning" role="alert">
            {transfersError}
          </p>
        )}
        {walletAddress && !transfersLoading && !transfersError && filtered.length > 0 && (
          <>
            <LiveTransferRows rows={pagedTransfers} go={go} />
            {filtered.length > pageSize && (
              <div className="pagination-bar">
                <Button
                  kind="secondary"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <span>
                  Page {safePage} of {totalPages}
                </span>
                <Button
                  kind="secondary"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </Button>
              </div>
            )}
          </>
        )}
        {walletAddress && !transfersLoading && !transfersError && filtered.length === 0 && (
          <EmptyState
            title={transfers?.length ? "No matching transfers" : "No transfers yet"}
            text={
              transfers?.length
                ? "Change the status filter or search term."
                : "Confirmed Devnet transfers from this wallet will appear here."
            }
            action={
              !transfers?.length ? (
                <Button onClick={() => go("/app/send")}>Send a gift</Button>
              ) : undefined
            }
          />
        )}
      </section>
    </>
  );
}

function EmptyState({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <div className="empty-illustration">
        <Gift />
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  );
}

function GiftDetail({
  go,
  giftId,
  draft,
}: {
  go: (to: string) => void;
  giftId: string;
  draft: MockGiftDraft;
}) {
  const client = useClient<SolanaClient>();
  const connectedWallet = useConnectedWallet(client);
  const { walletAddress, transfers, transfersError, transfersLoading, refresh } =
    useLiveWalletData();
  const [reclaiming, setReclaiming] = useState(false);
  const [reclaimError, setReclaimError] = useState("");
  const transfer = transfers?.find((item) => item.id === giftId);
  if (!walletAddress)
    return (
      <EmptyState
        title="Connect a wallet"
        text="Transfer details are linked to the wallet that created them."
        action={<Button onClick={() => go("/connect")}>Connect wallet</Button>}
      />
    );
  if (transfersLoading)
    return (
      <p className="inline-warning" role="status">
        Loading transfer details…
      </p>
    );
  if (transfersError)
    return (
      <EmptyState
        title="Transfer details unavailable"
        text={transfersError}
        action={<Button onClick={() => go("/app/gifts")}>Back to transfers</Button>}
      />
    );
  if (!transfer)
    return (
      <EmptyState
        title="Transfer not found"
        text="This transfer is not recorded for the connected wallet."
        action={<Button onClick={() => go("/app/gifts")}>Back to transfers</Button>}
      />
    );

  const isLocalDraft = giftId === draft.id && draft.created;
  const status = getLiveTransferStatus(transfer);
  const recipient = isLocalDraft ? draft.recipient : "Recipient";
  const claimUrl =
    isLocalDraft && draft.claimToken ? `${window.location.origin}/claim/${draft.claimToken}` : "";
  const escrowEvent = transfer.statusEvents.find((event) => event.toStatus === "LOCKED");
  const claimedEvent = transfer.statusEvents.find((event) => event.toStatus === "CLAIMED");
  const paidOutEvent = transfer.statusEvents.find((event) =>
    ["COMPLETED", "PAID_OUT"].includes(event.toStatus),
  );
  const isClaimed = [
    "CLAIMING",
    "ESCROW_SETTLED",
    "PAYOUT_INITIATED",
    "PAYOUT_FAILED",
    "COMPLETED",
    "CLAIMED",
    "PAYOUT_PENDING",
    "PAID_OUT",
  ].includes(transfer.status);
  const signatureUrl = transfer.transactionSignature
    ? `https://explorer.solana.com/tx/${encodeURIComponent(transfer.transactionSignature)}?cluster=devnet`
    : null;
  const isExpiredLocked =
    transfer.status === "LOCKED" && Date.parse(transfer.expiresAt) <= Date.now();
  const canReclaim = isExpiredLocked && Boolean(connectedWallet?.signer);
  const reclaimGift = async () => {
    if (!walletAddress || !connectedWallet?.signer || !isExpiredLocked) return;
    setReclaiming(true);
    setReclaimError("");
    try {
      const prepared = await prepareLiveReclaim(transfer.id, walletAddress);
      const instruction: Instruction = {
        programAddress: address(prepared.instruction.programAddress),
        accounts: prepared.instruction.accounts.map((account) => ({
          address: address(account.address),
          role: account.role,
        })),
        data: Uint8Array.from(window.atob(prepared.instruction.data), (character) =>
          character.charCodeAt(0),
        ),
      };
      const sent = await client.sendTransaction([instruction]);
      await confirmLiveReclaim(transfer.id, sent.context.signature);
      notify("Gift reclaimed", "Your expired escrow funds were returned to your wallet.");
      refresh();
    } catch (error) {
      setReclaimError(describeSignError(error));
    } finally {
      setReclaiming(false);
    }
  };
  return (
    <>
      <PageHeading
        eyebrow={`${giftId} · ${status.toUpperCase()}`}
        title={isLocalDraft ? `${recipient}’s gift` : "Gift transfer"}
        text={`Created ${formatTransferDate(transfer.createdAt)} on Solana Devnet.`}
        action={
          claimUrl ? (
            <Button
              kind="secondary"
              onClick={async () => await copyAndNotify(claimUrl, "Gift link copied")}
            >
              <Copy />
              Copy link
            </Button>
          ) : undefined
        }
      />
      <div className="detail-grid">
        <section className="panel gift-summary">
          <div className="summary-top">
            <span className="avatar">{recipient.slice(0, 1).toUpperCase()}</span>
            <div>
              <span>
                {isLocalDraft
                  ? `FOR ${recipient.toUpperCase()}`
                  : "RECIPIENT DETAILS NOT AVAILABLE"}
              </span>
              <Money
                value={Number(transfer.amountGhs)}
                token={`${transfer.amountToken} ${transfer.asset}`}
                large
              />
            </div>
            <StatusChip status={status} />
          </div>
          <blockquote>
            {isLocalDraft && draft.message
              ? `“${draft.message}”`
              : "Message is not included in wallet transfer history."}
          </blockquote>
          <div className="timeline">
            <div className="done">
              <span>
                <Check />
              </span>
              <div>
                <strong>Transfer created</strong>
                <small>{formatTransferDate(transfer.createdAt)}</small>
              </div>
            </div>
            <div className={Boolean(escrowEvent || transfer.transactionSignature) ? "done" : ""}>
              <span>{escrowEvent || transfer.transactionSignature ? <Check /> : null}</span>
              <div>
                <strong>Escrow locked</strong>
                <small>
                  {escrowEvent
                    ? formatTransferDate(escrowEvent.createdAt)
                    : transfer.transactionSignature
                      ? "Confirmed on Solana Devnet"
                      : "Not confirmed"}
                </small>
              </div>
            </div>
            <div className={Boolean(claimedEvent || isClaimed) ? "done" : ""}>
              <span>{claimedEvent || isClaimed ? <Check /> : null}</span>
              <div>
                <strong>Gift claimed</strong>
                <small>
                  {claimedEvent
                    ? formatTransferDate(claimedEvent.createdAt)
                    : isClaimed
                      ? status
                      : "No claim recorded"}
                </small>
              </div>
            </div>
            <div className={paidOutEvent ? "done" : ""}>
              <span>{paidOutEvent ? <Check /> : null}</span>
              <div>
                <strong>Mobile-money payout</strong>
                <small>
                  {paidOutEvent
                    ? formatTransferDate(paidOutEvent.createdAt)
                    : transfer.status === "PAYOUT_FAILED"
                      ? "Payout failed; recipient can retry"
                      : transfer.status === "PAYOUT_INITIATED"
                        ? "Off-ramp is processing the payout"
                        : transfer.status === "ESCROW_SETTLED"
                          ? "Escrow settled; payout is being prepared"
                          : "Not initiated"}
                </small>
              </div>
            </div>
          </div>
        </section>
        <aside className="panel detail-aside">
          <h3>Transfer details</h3>
          <div className="detail-lines">
            <span>
              <label>Token amount</label>
              <strong>
                {transfer.amountToken} {transfer.asset}
              </strong>
            </span>
            <span>
              <label>Gifto / delivery fees</label>
              <strong>Not charged on Devnet</strong>
            </span>
            <span>
              <label>PIN protected</label>
              <strong>{transfer.pinProtected ? "Yes" : "No"}</strong>
            </span>
            <span>
              <label>Expires</label>
              <strong>{formatTransferDate(transfer.expiresAt)}</strong>
            </span>
            <span>
              <label>Escrow</label>
              <strong>
                {transfer.escrowAddress
                  ? `${transfer.escrowAddress.slice(0, 5)}…${transfer.escrowAddress.slice(-5)}`
                  : "Not created"}
              </strong>
            </span>
            <span>
              <label>Transaction</label>
              {signatureUrl ? (
                <a href={signatureUrl} target="_blank" rel="noopener noreferrer">
                  View on Solana
                </a>
              ) : (
                <strong className="transaction-note">Not confirmed</strong>
              )}
            </span>
          </div>
          <Button
            kind="secondary"
            className="full"
            disabled={!canReclaim || reclaiming}
            onClick={() => void reclaimGift()}
          >
            {reclaiming
              ? "Reclaiming on Devnet…"
              : transfer.status === "REFUNDED"
                ? "Reclaimed to wallet"
                : isExpiredLocked
                  ? "Reclaim expired gift"
                  : "Available after expiry"}
          </Button>
          {reclaimError && (
            <p className="inline-warning" role="alert" style={{ marginTop: 10 }}>
              {reclaimError}
            </p>
          )}
        </aside>
      </div>
      <section className="receipt-card">
        <div>
          <Logo />
          <span>DEVNET TRANSFER</span>
        </div>
        <h3>{isLocalDraft ? `Gift for ${recipient}` : "Solana escrow transfer"}</h3>
        <Money
          value={Number(transfer.amountGhs)}
          token={`${transfer.amountToken} ${transfer.asset}`}
          large
        />
        <p>
          Wallet {walletAddress.slice(0, 4)}…{walletAddress.slice(-4)} · {giftId}
        </p>
        <span className="receipt-pattern" />
      </section>
    </>
  );
}

function SettingsPage({ go }: { go: (to: string) => void }) {
  const client = useClient<SolanaClient>();
  const connectedWallet = useConnectedWallet(client);
  const disconnect = useDisconnect(client);
  const [notifications, setNotifications] = useState([true, true, false]);
  const [workspace, setWorkspace] = useState<WalletWorkspace>(() => getActiveWorkspace());
  const [liquidity, setLiquidity] = useState<LiveLiquidityStatus | null>(null);
  const [liquidityLoading, setLiquidityLoading] = useState(true);
  const [liquidityError, setLiquidityError] = useState("");
  const walletAddress = connectedWallet?.account.address;
  const loadLiquidity = async () => {
    setLiquidityLoading(true);
    try {
      const data = await getLiveLiquidityStatus();
      setLiquidity(data);
      setLiquidityError("");
    } catch (error) {
      setLiquidityError(
        error instanceof Error ? error.message : "Could not load treasury liquidity.",
      );
    } finally {
      setLiquidityLoading(false);
    }
  };
  useEffect(() => {
    void loadLiquidity();
  }, []);
  useEffect(() => subscribeToWorkspaceUpdates(() => setWorkspace(getActiveWorkspace())), []);
  const changeWorkspace = (value: string) => {
    const nextWorkspace = walletWorkspaces.find((candidate) => candidate === value);
    if (!nextWorkspace) return;
    try {
      setActiveWorkspace(nextWorkspace);
    } catch {
      notify("Workspace not saved", "Check browser storage and try again.", "error");
    }
  };
  const disconnectWallet = async () => {
    try {
      await disconnect.dispatch();
      go("/");
    } catch (error) {
      notify(
        "Could not disconnect wallet",
        error instanceof Error ? error.message : "Try again.",
        "error",
      );
    }
  };
  return (
    <>
      <PageHeading
        eyebrow="PREFERENCES"
        title="Settings"
        text="Keep Gifto working the way you like."
      />
      <div className="settings-layout">
        <section className="panel settings-card">
          <h2>Connected wallet</h2>
          <div className="connected-wallet">
            <span className={`wallet-logo w${walletWorkspaces.indexOf(workspace)}`}>
              {workspace[0]}
            </span>
            <div>
              <strong>{walletAddress ? workspace : "No wallet connected"}</strong>
              <small>
                {walletAddress
                  ? `${walletAddress.slice(0, 4)}...${walletAddress.slice(-4)}`
                  : "Connect a wallet to create escrow gifts"}
              </small>
            </div>
            <Button
              kind="secondary"
              onClick={() => (walletAddress ? void disconnectWallet() : go("/connect"))}
            >
              {walletAddress ? "Disconnect" : "Connect wallet"}
            </Button>
          </div>
        </section>
        <section className="panel settings-card">
          <h2>Notifications</h2>
          <PushNotifications />
        </section>
        <section className="panel settings-card">
          <h2>Install app</h2>
          <p className="install-card-desc">
            Install Gifto to your home screen for quick access straight to your wallet connect hub.
          </p>
          <InstallAppButton />
        </section>
        <section className="panel settings-card">
          <h2>Gift defaults</h2>
          <label className="select-field">
            <span>Currency</span>
            <select className="select-control" defaultValue="GHS">
              <option value="GHS">GHS (Ghana cedi)</option>
            </select>
          </label>
          <label className="select-field">
            <span>Default expiry</span>
            <select className="select-control" defaultValue={mockExpiryOptions[0]}>
              {mockExpiryOptions.map((expiry) => (
                <option key={expiry}>{expiry}</option>
              ))}
            </select>
          </label>
        </section>
        <section className="panel settings-card">
          <h2>Notifications</h2>
          {["When a gift is opened", "When money is paid out", "Product updates"].map((n, i) => (
            <div className="notification-setting" key={n}>
              <span>{n}</span>
              <button
                className={`toggle ${notifications[i] ? "on" : ""}`}
                onClick={() => setNotifications(notifications.map((v, j) => (i === j ? !v : v)))}
              >
                <i />
              </button>
            </div>
          ))}
        </section>
        <section className="panel settings-card">
          <h2>Treasury & off-ramp liquidity</h2>
          {liquidityLoading && <p className="inline-warning">Loading treasury & off-ramp float…</p>}
          {liquidityError && (
            <p className="inline-warning" role="alert">
              {liquidityError}
            </p>
          )}
          {liquidity && (
            <div className="detail-lines">
              <span>
                <label>On-chain treasury</label>
                <strong>
                  {liquidity.treasuryBalances.sol} SOL · {liquidity.treasuryBalances.usdc} USDC
                </strong>
              </span>
              <span>
                <label>Treasury value (CoinGecko)</label>
                <strong>
                  {liquidity.treasuryValueGhs !== null
                    ? formatGhs(Number(liquidity.treasuryValueGhs))
                    : "Unavailable"}
                </strong>
              </span>
              <span>
                <label>Off-ramp GHS float</label>
                <strong>
                  {liquidity.offRampBalanceGhs !== null
                    ? formatGhs(Number(liquidity.offRampBalanceGhs))
                    : "Unavailable"}
                </strong>
              </span>
              <span>
                <label>Active escrow obligations</label>
                <strong>
                  {formatGhs(Number(liquidity.activeEscrowObligationsGhs))} (
                  {liquidity.activeEscrowCount})
                </strong>
              </span>
              <span>
                <label>Off-ramp coverage</label>
                <strong>
                  {liquidity.coverageStatus === "healthy"
                    ? "Healthy"
                    : liquidity.coverageStatus === "rebalance_needed"
                      ? `Rebalance needed (GH¢${liquidity.rebalanceNeededGhs})`
                      : "Off-ramp unconfigured"}
                </strong>
              </span>
            </div>
          )}
          <Button
            kind="secondary"
            className="full"
            onClick={() => void loadLiquidity()}
            disabled={liquidityLoading}
          >
            Refresh liquidity status
          </Button>
          <a
            className="attribution-link"
            href="https://www.coingecko.com/en/api?utm_source=gifto&utm_medium=referral"
            target="_blank"
            rel="noopener noreferrer"
          >
            <img src="/coingecko.svg" alt="CoinGecko" className="coingecko-logo-xs" />
            <span>Treasury valuations by CoinGecko API</span>
          </a>
        </section>
        <section className="panel settings-card">
          <h2>Help & support</h2>
          <button
            className="settings-link"
            onClick={() => window.dispatchEvent(new Event("gifto:open-support"))}
          >
            Visit help centre <ArrowRight />
          </button>
          <button
            className="settings-link"
            onClick={() => window.dispatchEvent(new Event("gifto:open-support"))}
          >
            Contact support <ArrowRight />
          </button>
          <p className="attribution">Price data by CoinGecko · Built on Solana</p>
        </section>
      </div>
    </>
  );
}

function DesignSystemPage() {
  return (
    <main className="ds-page">
      <header>
        <Logo />
        <div>
          <span>DESIGN SYSTEM</span>
          <strong>Gifto Foundations</strong>
        </div>
      </header>
      <section>
        <span className="section-index">01 / FOUNDATIONS</span>
        <h1>
          Warm clarity,
          <br />
          <em>built for trust.</em>
        </h1>
        <div className="swatches">
          {["#0D0E0E", "#F7F7F3", "#FFFFFF", "#C7F464", "#109D68", "#F2A33A", "#E55B4A"].map(
            (c) => (
              <div key={c}>
                <i style={{ background: c }} />
                <code>{c}</code>
              </div>
            ),
          )}
        </div>
      </section>
      <section>
        <span className="section-index">02 / TYPE & SPACE</span>
        <div className="type-samples">
          <h1>Display Serif</h1>
          <h2>Confident headings</h2>
          <p>Clear body copy for human moments and financial details.</p>
        </div>
        <div className="spacing-samples">
          {[4, 8, 12, 16, 24, 32, 48, 64].map((s) => (
            <div key={s}>
              <i style={{ width: s * 2 }} />
              <span>{s}</span>
            </div>
          ))}
        </div>
      </section>
      <section>
        <span className="section-index">03 / COMPONENTS</span>
        <div className="component-lab">
          <div className="button-row">
            <Button>Primary action</Button>
            <Button kind="secondary">Secondary</Button>
            <Button kind="mint">Mint action</Button>
          </div>
          <div className="button-row">
            <HealthBadge health="Liquid" />
            <HealthBadge health="Thin" />
            <HealthBadge health="Risky" />
            <StatusChip status="Opened" />
            <StatusChip status="Paid out" />
          </div>
          <div className="lab-grid">
            <StatCard label="TOTAL SENT" value="GH¢6,480" note="548.2 USDC" />
            <div className="panel">
              <Stepper current={2} />
            </div>
            <div className="toast">
              <Check />
              <span>
                <strong>Gift link copied</strong>
                <small>Ready to share with Ama.</small>
              </span>
              <X />
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

function HandoffPage() {
  const routes = [
    ["/", "Landing", "amount, estimate, FAQ open state"],
    [
      "/connect",
      "Default, connecting, rejected, not installed",
      "wallet provider, connection state",
    ],
    ["/app", "Populated, empty", "totals, wallet, token balances, recent gifts, activity"],
    ["/app/activity", "Feedback, empty", "ratings, reactions, thank-you messages, gift events"],
    ["/app/send", "Liquid, Thin, Risky", "token, balance, amount, recipient, message"],
    ["/app/send/rules", "PIN on/off", "PIN, expiry, fee payer"],
    [
      "/app/send/review",
      "Loading, live, stale, signing, error",
      "quote, rate, fees, health, timing",
    ],
    ["/app/send/done/:giftId", "Ready, copied", "gift link, PIN, expiry, QR payload"],
    ["/app/gifts", "Filtered, search, empty", "recipient, amount, status, date, actions"],
    [
      "/app/gifts/:giftId",
      "Waiting, opened, claimed, paid, expired, refunded",
      "timeline, rate, fees, transaction, expiry",
    ],
    ["/app/settings", "Connected", "wallet, currency, expiry, notifications"],
    [
      "/claim/:giftId",
      "Default, PIN, claimed, expired, invalid",
      "sender, message, cedi amount, PIN requirement",
    ],
    ["/claim/:giftId/receive", "Entry, verification", "network, phone, account name"],
    ["/claim/:giftId/confirm", "Live, rate expired", "gross, fee, net, countdown, destination"],
    ["/claim/:giftId/processing", "Securing, converting, sending", "current step, progress"],
    ["/claim/:giftId/done", "Paid, payout failed", "receipt, phone, reference, timestamp"],
  ];
  return (
    <main className="handoff-page">
      <header>
        <Logo />
        <Button kind="secondary">React-ready routes</Button>
      </header>
      <PageHeading
        eyebrow="GIFTO · PRODUCT HANDOFF"
        title="Routes, states and data."
        text="A build map for every responsive screen."
      />
      <div className="handoff-table">
        <div>
          <strong>Route</strong>
          <strong>States</strong>
          <strong>Required data</strong>
        </div>
        {routes.map(([route, states, data]) => (
          <div key={route}>
            <code>{route}</code>
            <span>{states}</span>
            <span>{data}</span>
          </div>
        ))}
      </div>
    </main>
  );
}

function NotFound({ go, app = false }: { go: (to: string) => void; app?: boolean }) {
  return (
    <EmptyState
      title="This page wandered off"
      text="The link may be old, but your gifts are still safe."
      action={<Button onClick={() => go(app ? "/app" : "/")}>Back home</Button>}
    />
  );
}

function AppContent() {
  const { path, go } = useRoute();
  const client = useClient<SolanaClient>();
  const connectedWallet = useConnectedWallet(client);
  const walletAddress = connectedWallet?.account.address;
  const { balances } = useLiveWalletData();
  const [dark, setDark] = useState(false);
  const [giftDraft, setGiftDraft] = useState<MockGiftDraft>(() => readMockGiftDraft());
  const [createdTransfer, setCreatedTransfer] = useState<PreparedTransfer | null>(null);
  const [profileWalletAddress, setProfileWalletAddress] = useState<string | undefined>();
  const [senderName, setSenderName] = useState("");
  const [senderNameInput, setSenderNameInput] = useState("");
  useEffect(() => {
    setProfileWalletAddress(walletAddress);
    const savedName = walletAddress ? readSenderDisplayName(walletAddress) : "";
    setSenderName(savedName);
    setSenderNameInput(savedName);
  }, [walletAddress]);
  useEffect(() => {
    const isPrivate = path.startsWith("/app") || path.startsWith("/claim/");
    const meta = document.querySelector('meta[name="robots"]');
    if (meta) {
      meta.setAttribute("content", isPrivate ? "noindex, nofollow" : "index, follow");
    }
  }, [path]);
  const activeSenderName = profileWalletAddress === walletAddress ? senderName : "";
  const submitSenderName = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!walletAddress) return;
    try {
      const savedName = saveSenderDisplayName(walletAddress, senderNameInput);
      setSenderName(savedName);
      notify("Name saved", "Your name will appear on the gifts you send.", "success");
    } catch (error) {
      notify(
        "Name could not be saved",
        error instanceof Error ? error.message : "Check your name and try again.",
        "error",
      );
    }
  };
  const onDraftChange = (patch: Partial<MockGiftDraft>) => {
    setGiftDraft((current) => saveMockGiftDraft({ ...current, ...patch }));
  };
  const onTransferCreated = (
    prepared: PreparedTransfer,
    confirmed: ConfirmedTransfer,
    quote: LiveQuote,
  ) => {
    setCreatedTransfer(prepared);
    setGiftDraft((current) =>
      saveMockGiftDraft({
        ...current,
        id: confirmed.transferId,
        claimToken: prepared.claimToken,
        transactionSignature: confirmed.transactionSignature,
        escrowAddress: confirmed.escrowAddress,
        lockedRate: Number(quote.tokenPriceGhs),
        amountToken: quote.amountToken,
        pinCode: "",
        created: true,
      }),
    );
  };
  const sendAnotherGift = () => {
    setCreatedTransfer(null);
    setGiftDraft(saveMockGiftDraft(createMockGiftDraft()));
    go("/app/send");
  };
  if (path === "/")
    return (
      <>
        <Landing go={go} dark={dark} setDark={setDark} />
        <FloatingConverter />
      </>
    );
  if (path === "/connect") return <ConnectPage go={go} />;
  if (path === "/design-system") return <DesignSystemPage />;
  if (path === "/handoff") return <HandoffPage />;
  if (path.startsWith("/app")) {
    let content: ReactNode;
    if (path === "/app") content = <Dashboard go={go} />;
    else if (path === "/app/activity") content = <ActivityPage go={go} />;
    else if (path === "/app/send")
      content = <SendWhat go={go} draft={giftDraft} onDraftChange={onDraftChange} />;
    else if (path === "/app/send/rules")
      content = <SendRules go={go} draft={giftDraft} onDraftChange={onDraftChange} />;
    else if (path === "/app/send/review")
      content = (
        <SendReview
          go={go}
          draft={giftDraft}
          senderName={activeSenderName}
          onCreate={onTransferCreated}
        />
      );
    else if (path.startsWith("/app/send/done/"))
      content = (
        <LinkReady
          go={go}
          draft={giftDraft}
          transfer={createdTransfer}
          onSendAnother={sendAnotherGift}
        />
      );
    else if (path === "/app/gifts") content = <GiftsPage go={go} />;
    else if (path.startsWith("/app/gifts/"))
      content = (
        <GiftDetail go={go} giftId={path.split("/").pop() || giftDraft.id} draft={giftDraft} />
      );
    else if (path === "/app/settings") content = <SettingsPage go={go} />;
    else content = <NotFound go={go} app />;
    return (
      <>
        <AppShell path={path} go={go} dark={dark} setDark={setDark}>
          {content}
        </AppShell>
        <FloatingConverter inApp />
        {walletAddress && profileWalletAddress === walletAddress && !activeSenderName && (
          <Modal
            title="What should we call you?"
            eyebrow="SET UP YOUR GIFTO PROFILE"
            onClose={() => undefined}
            dismissible={false}
          >
            <form className="support-form" onSubmit={submitSenderName}>
              <p>
                Your name appears on the gift card your recipient receives. You only need to set it
                once for this wallet in this browser.
              </p>
              <label>
                <span>Your name</span>
                <input
                  autoFocus
                  autoComplete="name"
                  maxLength={80}
                  required
                  value={senderNameInput}
                  onChange={(event) => setSenderNameInput(event.target.value)}
                  placeholder="Enter your name"
                />
              </label>
              <button className="button primary" type="submit" disabled={!senderNameInput.trim()}>
                Continue to dashboard
              </button>
            </form>
          </Modal>
        )}
      </>
    );
  }
  return (
    <main className="standalone-empty">
      <NotFound go={go} />
    </main>
  );
}

export default function LegacyApp() {
  return <AppContent />;
}
