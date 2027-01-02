import { lazy, Suspense, useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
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
import { Logo, Button, Modal, HealthBadge, Money, ThemeButton } from "./components/AppShared";
import LandingPage from "./landing/LandingPage";
const PeoplePage = lazy(() => import("./landing/PeoplePage"));
const BusinessPage = lazy(() => import("./landing/BusinessPage"));
const CoveragePage = lazy(() => import("./landing/CoveragePage"));
const HelpPage = lazy(() => import("./landing/TrustPages").then((m) => ({ default: m.HelpPage })));
const ProtectionPage = lazy(() =>
  import("./landing/TrustPages").then((m) => ({ default: m.ProtectionPage })),
);
const StatusPage = lazy(() =>
  import("./landing/TrustPages").then((m) => ({ default: m.StatusPage })),
);
const ChangelogPage = lazy(() => import("./landing/ChangelogPage"));
const BlogPage = lazy(() => import("./landing/BlogPage"));
const BlogPostPage = lazy(() => import("./landing/BlogPostPage"));
const ConnectPage = lazy(() => import("./connect/ConnectPage"));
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
function StatusChip({ status }: { status: string }) {
  return (
    <span className={`status status-${status.toLowerCase().replace(" ", "-")}`}>{status}</span>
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

function FloatingConverter({ inApp = false, dark = false }: { inApp?: boolean; dark?: boolean }) {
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

  const symbol = currency === "ghs" ? "GH¢" : "$";
  const formattedRate =
    Number.isFinite(unitPrice) && unitPrice > 0
      ? `${symbol}${unitPrice.toLocaleString("en-GH", {
          minimumFractionDigits: 2,
          maximumFractionDigits: unitPrice < 1 ? 4 : 2,
        })}`
      : null;
  const formattedResult =
    result !== null
      ? `${symbol}${result.toLocaleString("en-GH", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`
      : "—";
  const triggerText =
    Number.isFinite(unitPrice) && unitPrice > 0
      ? `${asset} · ${currency === "ghs" ? "GH¢" : "$"}${unitPrice.toLocaleString("en-GH", { maximumFractionDigits: 2 })}`
      : "Live rates";

  return (
    <div className={`floating-converter ${inApp ? "in-app" : ""} ${dark ? "dark" : ""}`}>
      {open && (
        <div
          className="floating-converter-popover"
          role="dialog"
          aria-label="CoinGecko live converter"
        >
          <div className="converter-header">
            <span className="converter-title">
              <img src="/coingecko.svg" alt="" className="coingecko-logo-xs" />
              Live Converter
              <span
                className={`converter-status-dot${loading ? " is-loading" : error ? " is-error" : ""}`}
                aria-hidden="true"
              />
            </span>
            <div className="converter-header-actions">
              <button
                type="button"
                className="converter-icon-btn"
                onClick={() => void loadRates()}
                aria-label="Refresh live rates"
                title="Refresh rates"
              >
                <RefreshCw size={15} />
              </button>
              <button
                type="button"
                className="converter-icon-btn"
                onClick={() => setOpen(false)}
                aria-label="Close converter"
                title="Close"
              >
                <X size={16} />
              </button>
            </div>
          </div>
          <div className="converter-body">
            <div className="converter-field">
              <label className="converter-label" htmlFor="converter-amount">
                You convert
              </label>
              <div className="converter-row">
                <input
                  id="converter-amount"
                  type="number"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  min="0"
                  step="0.01"
                  placeholder="1"
                  inputMode="decimal"
                />
                <select
                  id="converter-asset"
                  className="converter-pill-select"
                  aria-label="Token"
                  value={asset}
                  onChange={(e) => setAsset(e.target.value as GiftAsset)}
                >
                  <option value="USDC">USDC</option>
                  <option value="SOL">SOL</option>
                  <option value="PYTH">PYTH</option>
                </select>
              </div>
            </div>
            <div className="converter-field">
              <label className="converter-label" htmlFor="converter-currency">
                You get
              </label>
              <div className="converter-row">
                <strong className="converter-output" aria-live="polite">
                  {formattedResult}
                </strong>
                <select
                  id="converter-currency"
                  className="converter-pill-select"
                  aria-label="Currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as "ghs" | "usd")}
                >
                  <option value="ghs">GHS</option>
                  <option value="usd">USD</option>
                </select>
              </div>
            </div>
            <div className="converter-meta">
              <span className={`converter-meta-text${error ? " is-error" : ""}`}>
                {loading
                  ? "Loading live rates…"
                  : error
                    ? error
                    : formattedRate
                      ? `1 ${asset} = ${formattedRate}`
                      : "Live rates unavailable."}
              </span>
              <a
                href="https://www.coingecko.com/en/api?utm_source=staavlo&utm_medium=referral"
                target="_blank"
                rel="noopener noreferrer"
                className="converter-attribution"
              >
                CoinGecko
              </a>
            </div>
          </div>
        </div>
      )}
      <button
        type="button"
        className={`floating-converter-trigger ${open ? "active" : ""}`}
        onClick={() => setOpen(!open)}
        aria-label={`${open ? "Close" : "Open"} CoinGecko live converter — ${triggerText}`}
        aria-expanded={open}
        title="Live CoinGecko converter"
      >
        <img src="/coingecko.svg" alt="CoinGecko" className="coingecko-logo-sm" />
        <span>{triggerText}</span>
      </button>
    </div>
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
    notify("Message sent", "The Staavlo team will reply by email.");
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
            <span>Staavlo / </span>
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
    LOCKED: "Escrow locked",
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
        title="Your Staavlo dashboard"
        text={
          walletAddress
            ? "Live balances and confirmed transfers."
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
              <span className="eyebrow">YOUR FUNDS</span>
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
                    ? `${uiTokens.length} assets read from your wallet${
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
            href="https://www.coingecko.com/en/api?utm_source=staavlo&utm_medium=referral"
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
            <span className="eyebrow">LATEST</span>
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
            text="Confirmed transfers from this wallet will appear here."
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
                : "Supported asset";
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
          href="https://www.coingecko.com/en/api?utm_source=staavlo&utm_medium=referral"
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
      setSigningStage("Confirming transaction…");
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
        setSigningStage("Confirming transaction…");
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
      text="Review the live conversion and approve the escrow in your wallet."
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
            href="https://www.coingecko.com/en/api?utm_source=staavlo&utm_medium=referral"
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
            <strong>Escrow</strong>
            <p>Your approved gift amount is held by the program until claim or expiry.</p>
          </div>
        </div>
      </div>
      <div className="timing-hint">
        <Clock3 />
        <span>
          <strong>Important</strong> This flow locks tokens only. It does not initiate a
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
        text="This transfer has not been confirmed."
        action={<Button onClick={() => go("/app/send/review")}>Return to review</Button>}
      />
    );
  }
  return (
    <div className="success-page">
      <div className="success-icon">
        <Check />
      </div>
      <span className="eyebrow">GIFT CREATED</span>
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
        eyebrow="YOUR TRANSFERS"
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
                : "Confirmed transfers from this wallet will appear here."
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
        text={`Created ${formatTransferDate(transfer.createdAt)}.`}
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
                      ? "Confirmed on-chain"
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
              <label>Staavlo / delivery fees</label>
              <strong>Not charged</strong>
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
              ? "Reclaiming…"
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
          <span>ESCROW TRANSFER</span>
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
        text="Keep Staavlo working the way you like."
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
            Install Staavlo to your home screen for quick access straight to your wallet connect hub.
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
            href="https://www.coingecko.com/en/api?utm_source=staavlo&utm_medium=referral"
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
          <strong>Staavlo Foundations</strong>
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

const DEFAULT_DESCRIPTION =
  "Staavlo lets you send crypto from any wallet and receive local money across Africa. Share one link. No wallet or sign-up needed to get paid.";

const PAGE_META: Record<string, { title: string; description: string }> = {
  "/": {
    title: "Staavlo",
    description: DEFAULT_DESCRIPTION,
  },
  "/people": {
    title: "Staavlo People",
    description:
      "Send crypto with one private link and let your person receive local money across Africa. No wallet, app or sign-up needed to claim it.",
  },
  "/business": {
    title: "Staavlo Business",
    description:
      "Pay your team across Africa from one crypto wallet. Fund payroll once and staff receive local money. Payroll is coming soon. Join the waitlist.",
  },
  "/coverage": {
    title: "Staavlo Coverage",
    description:
      "See every country where Staavlo pays out local money, the currencies you can pay with, and the payout methods and providers for each corridor.",
  },
  "/connect": {
    title: "Staavlo — Connect a wallet",
    description:
      "Connect a Solana wallet to Staavlo and send crypto that pays out local money across Africa. Pay with Phantom, Solflare, Backpack or another wallet.",
  },
  "/help": {
    title: "Staavlo — Help & support",
    description:
      "Get help with Staavlo transfers, payout timing, wallet connection and claim links. Read the answers to common questions or contact support.",
  },
  "/status": {
    title: "Staavlo — Track transfer",
    description:
      "Track a Staavlo transfer with your reference code and see the latest payout status from wallet funding to local money delivery.",
  },
  "/protection": {
    title: "Staavlo — How your money is protected",
    description:
      "Learn how Staavlo protects your money with on-chain escrow on Solana, time-limited locks, reclaim for unclaimed transfers and clear payout records.",
  },
  "/blog": {
    title: "Staavlo Blog",
    description:
      "Guides and notes from Staavlo on sending crypto, mobile money payouts, Africa remittance costs and stablecoin payments on Solana.",
  },
  "/terms": {
    title: "Staavlo — Terms of service",
    description:
      "Read the Staavlo terms of service that cover wallet use, transfer rules, payout timing, fees and your rights when using the service.",
  },
  "/privacy": {
    title: "Staavlo — Privacy policy",
    description:
      "Read how Staavlo collects, uses and protects personal data, including wallet addresses, transfer details and payout information.",
  },
  "/fees": {
    title: "Staavlo — Fees",
    description:
      "See how Staavlo fees work on transfers: the service fee, the live CoinGecko exchange rate and what the recipient receives in local money.",
  },
  "/app": {
    title: "Staavlo — Dashboard",
    description: DEFAULT_DESCRIPTION,
  },
  "/changelog": {
    title: "Staavlo — Changelog",
    description: "See what is new in Staavlo: product updates, payout corridors and new payment features.",
  },
};

function getPageMeta(path: string) {
  if (PAGE_META[path]) return PAGE_META[path];
  if (path.startsWith("/blog/")) return PAGE_META["/blog"];
  if (path.startsWith("/app")) return PAGE_META["/app"];
  return { title: "Staavlo", description: DEFAULT_DESCRIPTION };
}

function AppContent() {
  const { path, go } = useRoute();
  const client = useClient<SolanaClient>();
  const connectedWallet = useConnectedWallet(client);
  const walletAddress = connectedWallet?.account.address;
  const { balances } = useLiveWalletData();
  const [dark, setDarkState] = useState(() => {
    try {
      return window.localStorage.getItem("gifto-theme") === "dark";
    } catch {
      return false;
    }
  });
  const setDark = useCallback((value: boolean) => {
    setDarkState(value);
    try {
      window.localStorage.setItem("gifto-theme", value ? "dark" : "light");
    } catch {
      // Storage may be blocked; keep the in-memory choice.
    }
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);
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
    const pageMeta = getPageMeta(path);
    document.title = pageMeta.title;
    const setContent = (selector: string, value: string) => {
      const el = document.querySelector(selector);
      if (el) el.setAttribute("content", value);
    };
    const pageUrl = `https://sendgifto.vercel.app${path === "/" ? "/" : path}`;
    setContent('meta[name="description"]', pageMeta.description);
    setContent('meta[property="og:title"]', pageMeta.title);
    setContent('meta[property="og:description"]', pageMeta.description);
    setContent('meta[property="og:url"]', pageUrl);
    setContent('meta[name="twitter:title"]', pageMeta.title);
    setContent('meta[name="twitter:description"]', pageMeta.description);
    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.setAttribute("href", pageUrl);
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
        <LandingPage go={go} dark={dark} setDark={setDark} />
        <FloatingConverter dark={dark} />
      </>
    );
  if (path === "/people")
    return (
      <>
        <Suspense fallback={null}>
          <PeoplePage go={go} dark={dark} setDark={setDark} />
        </Suspense>
        <FloatingConverter dark={dark} />
      </>
    );
  if (path === "/business")
    return (
      <>
        <Suspense fallback={null}>
          <BusinessPage go={go} dark={dark} setDark={setDark} />
        </Suspense>
        <FloatingConverter dark={dark} />
      </>
    );
  if (path === "/coverage")
    return (
      <>
        <Suspense fallback={null}>
          <CoveragePage go={go} dark={dark} setDark={setDark} />
        </Suspense>
        <FloatingConverter dark={dark} />
      </>
    );
  if (path === "/status")
    return (
      <Suspense fallback={null}>
        <StatusPage go={go} dark={dark} setDark={setDark} />
      </Suspense>
    );
  if (path === "/protection")
    return (
      <Suspense fallback={null}>
        <ProtectionPage go={go} dark={dark} setDark={setDark} />
      </Suspense>
    );
  if (path === "/help")
    return (
      <Suspense fallback={null}>
        <HelpPage go={go} dark={dark} setDark={setDark} />
      </Suspense>
    );
  if (path === "/changelog")
    return (
      <Suspense fallback={null}>
        <ChangelogPage go={go} dark={dark} setDark={setDark} />
      </Suspense>
    );
  if (path === "/blog")
    return (
      <Suspense fallback={null}>
        <BlogPage go={go} dark={dark} setDark={setDark} />
      </Suspense>
    );
  if (path.startsWith("/blog/")) {
    const slug = path.replace("/blog/", "");
    return (
      <Suspense fallback={null}>
        <BlogPostPage slug={slug} go={go} dark={dark} setDark={setDark} />
      </Suspense>
    );
  }
  if (path === "/connect")
    return (
      <Suspense fallback={null}>
        <ConnectPage go={go} dark={dark} setDark={setDark} />
      </Suspense>
    );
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
        <FloatingConverter inApp dark={dark} />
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
