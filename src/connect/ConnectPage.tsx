import { useEffect, useState } from "react";
import { useClient } from "@solana/react";
import { useConnectedWallet, useConnect, useWallets } from "@solana/kit-plugin-wallet/react";

import { setActiveWorkspace, walletWorkspaces, type WalletWorkspace } from "../lib/mockWorkspace";
import type { SolanaClient } from "../lib/solana/client";
import { formatWalletAddress } from "../lib/senderProfile";
import { HeroGridTrail } from "../landing/HeroGridTrail";
import { InstallAppButton } from "../components/InstallAppButton";
import { Button, StaavloLogo } from "../components/AppShared";
import { Sun, Moon } from "../components/Icons";
import { MdArrowBack, MdArrowForward, MdCheck, MdQrCode2 } from "react-icons/md";
import { SiBitcoin, SiEthereum } from "react-icons/si";

import "./connect.css";

/**
 * Assets for the "Pay from another wallet" tab. Set `depositAddress` once a
 * non-Solana deposit provider is connected; the tab then shows the address card.
 */
const OTHER_ASSETS = [
  {
    id: "btc",
    name: "Bitcoin",
    ticker: "BTC",
    network: "Bitcoin network",
    color: "#f7931a",
    Icon: SiBitcoin,
    depositAddress: "",
  },
  {
    id: "eth",
    name: "Ethereum",
    ticker: "ETH",
    network: "Ethereum · ERC-20",
    color: "#8a92ff",
    Icon: SiEthereum,
    depositAddress: "",
  },
] as const;

function notify(message: string, detail = "", kind: "success" | "info" | "error" = "success") {
  window.dispatchEvent(new CustomEvent("gifto:toast", { detail: { message, detail, kind } }));
}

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
  const [state, setState] = useState<"default" | "connecting" | "error" | "not-installed">("default");
  const [pendingWorkspace, setPendingWorkspace] = useState<WalletWorkspace | null>(null);
  const [failedIcons, setFailedIcons] = useState<Record<string, boolean>>({});
  const [method, setMethod] = useState<"solana" | "other">("solana");
  const [assetId, setAssetId] = useState<(typeof OTHER_ASSETS)[number]["id"]>("btc");
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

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
                <span>You can reclaim unclaimed transfers</span>
              </li>
            </ul>
          </div>

          <div className="cp-install-row">
            <InstallAppButton label="Install Staavlo app" />
          </div>
        </aside>

        <section className="cp-right" aria-label="Payment choices">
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
              <div className="cp-method-tabs" role="tablist" aria-label="Payment method">
                <button
                  type="button"
                  role="tab"
                  aria-selected={method === "solana"}
                  className={method === "solana" ? "is-active" : ""}
                  onClick={() => setMethod("solana")}
                >
                  Connect a Solana wallet
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={method === "other"}
                  className={method === "other" ? "is-active" : ""}
                  onClick={() => setMethod("other")}
                >
                  Pay from another wallet
                </button>
              </div>

              {method === "solana" ? (
                <div className="cp-method-panel" role="tabpanel">
                  <div className="cp-wallet-options" role="list">
                    {walletWorkspaces.map((workspace) => {
                      const wallet = wallets.find(
                        (candidate) => candidate.name.toLowerCase() === workspace.toLowerCase(),
                      );
                      const isConnecting = pendingWorkspace === workspace;
                      const iconSrc =
                        wallet?.icon || `/wallets/${workspace.toLowerCase()}.svg`;
                      return (
                        <button
                          key={workspace}
                          type="button"
                          role="listitem"
                          className={`cp-wallet-option${isConnecting ? " is-connecting" : ""}`}
                          disabled={connectWallet.isRunning || state === "connecting"}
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
                          {isConnecting ? (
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
                      onClick={() => setMethod("other")}
                    >
                      <span className="cp-wallet-icon" aria-hidden="true">
                        <OtherWalletsGlyph />
                      </span>
                      <span className="cp-wallet-name">Other Solana wallets</span>
                      <MdArrowForward size={20} className="cp-wallet-arrow" aria-hidden="true" />
                    </button>
                  </div>

                  {state === "connecting" && (
                    <div className="cp-status" role="status" aria-live="polite">
                      Connecting… Approve the request in your wallet app.
                    </div>
                  )}

                  {state === "not-installed" && (
                    <div className="cp-message cp-message--error" role="alert">
                      Wallet not detected. Install or enable it, then refresh this page.
                    </div>
                  )}

                  {state === "error" && (
                    <div className="cp-message cp-message--error" role="alert">
                      <p>Connection rejected or failed. Check your wallet and try again.</p>
                      <Button kind="secondary" onClick={() => setState("default")}>
                        Try again
                      </Button>
                    </div>
                  )}

                  {connectedWallet && (
                    <div className="cp-connected">
                      <p>
                        Connected:{" "}
                        <strong>{formatWalletAddress(connectedWallet.account.address)}</strong>
                      </p>
                      <Button onClick={() => go("/app")}>Continue to dashboard</Button>
                    </div>
                  )}

                  <p className="cp-footnote">
                    Wallet not installed?{" "}
                    <button
                      type="button"
                      className="cp-footnote-link"
                      onClick={() => setState("not-installed")}
                    >
                      Get a wallet
                    </button>
                  </p>
                </div>
              ) : (
                <div className="cp-other-wallet" role="tabpanel">
                  <div className="cp-asset-grid" role="radiogroup" aria-label="Choose asset">
                    {OTHER_ASSETS.map((asset) => {
                      const selected = asset.id === assetId;
                      return (
                        <button
                          key={asset.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          className={`cp-asset-card${selected ? " is-active" : ""}`}
                          onClick={() => setAssetId(asset.id)}
                        >
                          <span
                            className="cp-asset-logo"
                            style={{ color: asset.color }}
                            aria-hidden="true"
                          >
                            <asset.Icon size={22} />
                          </span>
                          <span className="cp-asset-copy">
                            <strong>{asset.name}</strong>
                            <span>{asset.ticker}</span>
                          </span>
                          {selected && (
                            <MdCheck size={18} className="cp-asset-check" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {(() => {
                    const asset = OTHER_ASSETS.find((item) => item.id === assetId) ?? OTHER_ASSETS[0];
                    return (
                      <div className="cp-deposit">
                        <div className="cp-deposit-head">
                          <span className="cp-deposit-icon" aria-hidden="true">
                            <MdQrCode2 size={26} />
                          </span>
                          <div className="cp-deposit-copy">
                            <strong>Send {asset.ticker} from another wallet</strong>
                            <span>{asset.network}</span>
                          </div>
                          <span className="cp-deposit-status">Not enabled yet</span>
                        </div>
                        <p className="cp-deposit-note">
                          {asset.name} deposits are not enabled yet. A live QR code and deposit
                          address will appear here when {asset.name} support is turned on. You can
                          send with a Solana wallet today.
                        </p>
                        <button
                          type="button"
                          className="cp-deposit-action"
                          onClick={() => setMethod("solana")}
                        >
                          Connect a Solana wallet
                          <MdArrowForward size={16} aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
