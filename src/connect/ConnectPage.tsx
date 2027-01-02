import { useEffect, useState } from "react";
import { useClient } from "@solana/react";
import { useConnectedWallet, useConnect, useWallets } from "@solana/kit-plugin-wallet/react";
import { QRCodeSVG } from "qrcode.react";

import { setActiveWorkspace, walletWorkspaces, type WalletWorkspace } from "../lib/mockWorkspace";
import type { SolanaClient } from "../lib/solana/client";
import { formatWalletAddress } from "../lib/senderProfile";
import { HeroGridTrail } from "../landing/HeroGridTrail";
import { InstallAppButton } from "../components/InstallAppButton";
import { Button, StaavloLogo } from "../components/AppShared";
import { Sun, Moon } from "../components/Icons";
import { MdArrowBack, MdArrowForward, MdCheck, MdContentCopy } from "react-icons/md";
import {
  EVM_CHAINS,
  WALLETCONNECT_UNAVAILABLE_MESSAGE,
  connectEvm,
  hasInjectedEvmWallet,
  isWalletConnectConfigured,
  type EvmConnection,
} from "../wallets/evmConnect";
import { logWalletError, sanitizeWalletError } from "../wallets/errors";
import { notify } from "../ui/toast";
import {
  clearTransferDraft,
  createTransferDraft,
  restoreTransferDraft,
  saveTransferDraft,
} from "../wallets/draftPersistence";
import { READ_ONLY_NOTICE, readOnlyEvmBalance } from "../wallets/readOnlyBalances";
import {
  clearMwaAuthToken,
  isAndroidDevice,
  isInAppBrowser,
  isMobileDevice,
  planSolanaHandoff,
  readMwaAuthToken,
  shouldUseMwa,
} from "../wallets/solanaMwa";
import type { ConnectionState, EvmChainId, TransferDraft, WalletRail } from "../wallets/types";

import "./connect.css";

function OtherWalletsGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="cp-glyph cp-glyph--other" aria-hidden="true">
      <circle cx="7.5" cy="7.5" r="2.7" fill="currentColor" />
      <circle cx="16.5" cy="7.5" r="2.7" fill="currentColor" />
      <circle cx="7.5" cy="16.5" r="2.7" fill="currentColor" />
      <circle cx="16.5" cy="16.5" r="2.7" fill="currentColor" />
    </svg>
  );
}

export default function ConnectPage({
  go,
  dark,
  setDark,
}: {
  go: (to: string) => void;
  dark: boolean;
  setDark: (value: boolean) => void;
}) {
  const client = useClient<SolanaClient>();
  const wallets = useWallets(client);
  const connectedWallet = useConnectedWallet(client);
  const connectWallet = useConnect(client);
  const [rail, setRail] = useState<WalletRail>("solana");
  const [state, setState] = useState<ConnectionState>("idle");
  const [pendingWorkspace, setPendingWorkspace] = useState<WalletWorkspace | null>(null);
  const [evmChainId, setEvmChainId] = useState<EvmChainId>(8453);
  const [evmAccount, setEvmAccount] = useState<EvmConnection | null>(null);
  const [evmBalance, setEvmBalance] = useState("…");
  const [failedIcons, setFailedIcons] = useState<Record<string, boolean>>({});
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [draft, setDraft] = useState<TransferDraft | null>(null);
  const [showFallback, setShowFallback] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusText, setStatusText] = useState("");

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    let alive = true;
    void restoreTransferDraft().then((restored) => {
      if (alive && restored) {
        setDraft(restored);
        setRail(restored.rail);
      }
    });
    const params = new URLSearchParams(window.location.search);
    if (params.get("mwa") === "return" && readMwaAuthToken()) {
      setState("returning");
      setStatusText("Returning from your wallet app…");
      window.setTimeout(() => setState("idle"), 900);
    }
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (state !== "connecting" || !pendingWorkspace || !connectedWallet?.account) return;
    if (connectedWallet.wallet.name !== pendingWorkspace) return;
    try {
      setActiveWorkspace(pendingWorkspace);
      setPendingWorkspace(null);
      setState("connected");
      setStatusText("Wallet connected.");
      go("/app");
    } catch (error) {
      logWalletError("Solana workspace save failed", error);
      setPendingWorkspace(null);
      setState("error");
      notify(sanitizeWalletError(error), "", "error", { key: "wallet-error" });
    }
  }, [connectedWallet, go, pendingWorkspace, state]);

  useEffect(() => {
    if (state !== "connected" || rail !== "evm" || !evmAccount) return;
    const chain = EVM_CHAINS.find((item) => item.id === evmAccount.chainId);
    if (!chain) return;
    let alive = true;
    setEvmBalance("…");
    void readOnlyEvmBalance(chain.rpcUrl, evmAccount.address, chain.currency).then((balance) => {
      if (alive) setEvmBalance(balance.amount);
    });
    return () => {
      alive = false;
    };
  }, [evmAccount, rail, state]);

  /** Show one sanitized error toast and no inline error copy. */
  const failWallet = (context: string, error: unknown) => {
    logWalletError(context, error);
    setPendingWorkspace(null);
    setState("error");
    setStatusText("");
    notify(sanitizeWalletError(error), "", "error", { key: "wallet-error" });
  };

  const beginSolanaHandoff = async () => {
    const handoff = planSolanaHandoff();
    if (handoff.mode !== "injected") {
      setState("returning");
      setStatusText("Opening your wallet app to approve the connection…");
      if (handoff.url) window.location.href = handoff.url;
      return;
    }
  };

  const connect = async (workspace: WalletWorkspace) => {
    const nextDraft = createTransferDraft({ rail: "solana" });
    await saveTransferDraft(nextDraft);
    setDraft(nextDraft);
    const handoff = planSolanaHandoff();
    const wallet = wallets.find(
      (candidate) => candidate.name.toLowerCase() === workspace.toLowerCase(),
    );
    // No injected wallet here: on mobile, deep-link into the wallet app instead
    // of showing an extension error.
    if (!wallet) {
      if (handoff.mode !== "injected" && handoff.url) {
        setState("returning");
        setStatusText("Opening your wallet app to approve the connection…");
        window.location.href = handoff.url;
        return;
      }
      failWallet("Solana connect: no wallet detected", new Error("no provider"));
      return;
    }
    setPendingWorkspace(null);
    setState("connecting");
    setStatusText("Approve the connection request in your wallet app.");
    try {
      await beginSolanaHandoff();
      if (shouldUseMwa() && isAndroidDevice() && !isInAppBrowser()) {
        setStatusText("Waiting for your wallet app to return…");
      }
      await connectWallet.dispatch(wallet);
      setPendingWorkspace(workspace);
      setState("connected");
    } catch (error) {
      failWallet("Solana connect failed", error);
    }
  };

  const connectEvmChain = async () => {
    const nextDraft = createTransferDraft({ rail: "evm" });
    await saveTransferDraft(nextDraft);
    setDraft(nextDraft);
    setState("connecting");
    setStatusText("Approve the connection request in your wallet.");
    try {
      const account = await connectEvm(evmChainId);
      setEvmAccount(account);
      setState("connected");
      setStatusText(`${account.walletName} connected on ${EVM_CHAINS.find((c) => c.id === evmChainId)?.name}.`);
    } catch (error) {
      failWallet("EVM connect failed", error);
    }
  };

  const resetState = () => {
    setState("idle");
    setStatusText("");
    setPendingWorkspace(null);
    setShowFallback(false);
  };

  const solanaAddress = connectedWallet?.account.address;
  const attachedAddress =
    rail === "solana" ? solanaAddress : evmAccount?.address;
  const isConnecting = state === "connecting" || state === "returning";
  const walletConnectConfigured = isWalletConnectConfigured();
  const injectedEvm = hasInjectedEvmWallet();
  const mobileBrowser = isInAppBrowser() || isMobileDevice();
  const currentPageUrl = typeof window !== "undefined" ? window.location.href : "";

  const copyAddress = async () => {
    if (!attachedAddress) return;
    try {
      await navigator.clipboard.writeText(attachedAddress);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <main className={`cp-page ${dark ? "dark" : ""}`}>
      <div className="cp-shell">
        <aside className="cp-panel" aria-label="Payment reassurance">
          <HeroGridTrail
            reducedMotion={reducedMotion}
            keepOutSelector=".cp-panel-top .logo, .cp-panel-center, .cp-install-row, button, a"
            topSafe={24}
          />
          <div className="cp-panel-top">
            <StaavloLogo onClick={() => go("/")} dark />
          </div>

          <div className="cp-panel-center">
            <h1 className="cp-panel-title">How do you want to pay?</h1>
            <ul className="cp-reassure-list">
              <li>
                <MdCheck size={16} aria-hidden="true" />
                <span>You approve every payment</span>
              </li>
              <li>
                <MdCheck size={16} aria-hidden="true" />
                <span>We never ask for your recovery phrase</span>
              </li>
              <li>
                <MdCheck size={16} aria-hidden="true" />
                <span>Expired transfers are reclaimed as USDC</span>
              </li>
            </ul>
          </div>

          <div className="cp-install-row">
            <InstallAppButton label="Install Staavlo app" />
          </div>
        </aside>

        <section className="cp-right" aria-label="Wallet connection">
          <header className="cp-topbar">
            <button type="button" className="cp-back-link" onClick={() => go("/")}>
              <MdArrowBack size={18} aria-hidden="true" />
              <span>Back to home</span>
            </button>
            <button
              type="button"
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              className="cp-theme-toggle"
              onClick={() => setDark(!dark)}
            >
              {dark ? <Sun size={22} /> : <Moon size={22} />}
            </button>
          </header>

          <div className="cp-right-body">
            <div className="cp-connect">
              <div className="cp-method-tabs" role="tablist" aria-label="Wallet rail">
                <button
                  type="button"
                  role="tab"
                  aria-selected={rail === "solana"}
                  className={rail === "solana" ? "is-active" : ""}
                  onClick={() => {
                    setRail("solana");
                    resetState();
                  }}
                >
                  Solana (MWA / Wallet)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={rail === "evm"}
                  className={rail === "evm" ? "is-active" : ""}
                  onClick={() => {
                    setRail("evm");
                    resetState();
                  }}
                >
                  EVM (WalletConnect)
                </button>
              </div>

              <p className="cp-readonly" role="note">
                {READ_ONLY_NOTICE}
              </p>

              {draft && (
                <p className="cp-draft" role="status">
                  Draft restored ({draft.corridor}
                  {draft.amount ? ` · ${draft.amount}` : ""}) · ref {draft.nonce.slice(0, 8)}
                </p>
              )}

              {rail === "solana" ? (
                <div className="cp-method-panel" role="tabpanel">
                  <div className="cp-wallet-options" role="list">
                    {walletWorkspaces.map((workspace) => {
                      const wallet = wallets.find(
                        (candidate) => candidate.name.toLowerCase() === workspace.toLowerCase(),
                      );
                      const connecting = pendingWorkspace === workspace;
                      const iconSrc = wallet?.icon || `/wallets/${workspace.toLowerCase()}.svg`;
                      return (
                        <button
                          key={workspace}
                          type="button"
                          role="listitem"
                          className={`cp-wallet-option${connecting ? " is-connecting" : ""}`}
                          disabled={connectWallet.isRunning || isConnecting}
                          onClick={() => void connect(workspace)}
                        >
                          <span className="cp-wallet-icon" aria-hidden="true">
                            {failedIcons[workspace] ? (
                              <span className="cp-wallet-initial">{workspace[0]}</span>
                            ) : (
                              <img
                                src={iconSrc}
                                alt=""
                                className={`cp-wallet-logo cp-wallet-logo--${workspace.toLowerCase()}`}
                                onError={() =>
                                  setFailedIcons((current) => ({
                                    ...current,
                                    [workspace]: true,
                                  }))
                                }
                              />
                            )}
                          </span>
                          <span className="cp-wallet-name">{workspace}</span>
                          {connecting ? (
                            <span className="cp-spinner" aria-hidden="true" />
                          ) : (
                            <MdArrowForward size={20} className="cp-wallet-arrow" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      role="listitem"
                      className="cp-wallet-option"
                      onClick={() => setRail("evm")}
                    >
                      <span className="cp-wallet-icon" aria-hidden="true">
                        <OtherWalletsGlyph />
                      </span>
                      <span className="cp-wallet-name">Other wallets (EVM)</span>
                      <MdArrowForward size={20} className="cp-wallet-arrow" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="cp-other-wallet" role="tabpanel">
                  <div className="cp-asset-grid" role="radiogroup" aria-label="Choose network">
                    {EVM_CHAINS.map((chain) => {
                      const selected = chain.id === evmChainId;
                      return (
                        <button
                          key={chain.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          className={`cp-asset-card${selected ? " is-active" : ""}`}
                          onClick={() => setEvmChainId(chain.id)}
                        >
                          <span className="cp-asset-copy">
                            <strong>{chain.name}</strong>
                            <span>{chain.fundingNote}</span>
                          </span>
                          <span className="cp-asset-radio" aria-hidden="true">
                            {selected && <MdCheck size={16} className="cp-asset-check" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {injectedEvm || walletConnectConfigured ? (
                    <button
                      type="button"
                      className="cp-deposit-action"
                      disabled={isConnecting}
                      onClick={() => void connectEvmChain()}
                    >
                      {injectedEvm ? "Connect browser wallet" : "Connect with WalletConnect"}
                      <MdArrowForward size={16} aria-hidden="true" />
                    </button>
                  ) : mobileBrowser ? (
                    <a
                      className="cp-deposit-action"
                      href={currentPageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open in wallet app
                      <MdArrowForward size={16} aria-hidden="true" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      className="cp-deposit-action"
                      disabled={isConnecting}
                      onClick={() => void connectEvmChain()}
                    >
                      Connect browser wallet
                      <MdArrowForward size={16} aria-hidden="true" />
                    </button>
                  )}
                  {!injectedEvm && !walletConnectConfigured && (
                    <p className="cp-footnote">{WALLETCONNECT_UNAVAILABLE_MESSAGE}</p>
                  )}
                </div>
              )}

              {statusText && state !== "error" && (
                <p className="cp-status" role="status" aria-live="polite">
                  {statusText}
                </p>
              )}

              {state === "connected" && attachedAddress && (
                <div className="cp-connected">
                  <p>
                    Connected:{" "}
                    <strong>{formatWalletAddress(attachedAddress)}</strong>
                    {rail === "evm" && <> · Balance {evmBalance} ETH (read-only)</>}
                  </p>
                  {rail === "solana" ? (
                    <Button onClick={() => go("/app")}>Continue to dashboard</Button>
                  ) : (
                    <Button onClick={() => go("/app")}>Continue to send</Button>
                  )}
                  {!showFallback && (
                    <button
                      type="button"
                      className="cp-footnote-link"
                      onClick={() => setShowFallback(true)}
                    >
                      Use QR or address fallback at send
                    </button>
                  )}
                  {showFallback && (
                    <div className="cp-fallback">
                      <span className="cp-fallback__qr" aria-hidden="true">
                        <QRCodeSVG value={attachedAddress} size={112} marginSize={1} />
                      </span>
                      <div>
                        <strong>One-time address fallback</strong>
                        <code>{attachedAddress}</code>
                        <button type="button" className="cp-footnote-link" onClick={() => void copyAddress()}>
                          <MdContentCopy size={13} aria-hidden="true" /> {copied ? "Copied" : "Copy address"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {rail === "solana" && (
                <p className="cp-footnote">
                  Trouble connecting?{" "}
                  <button
                    type="button"
                    className="cp-footnote-link"
                    onClick={() => {
                      clearMwaAuthToken();
                      clearTransferDraft();
                      resetState();
                    }}
                  >
                    Reset connection
                  </button>
                </p>
              )}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
