import { useEffect, useState } from "react";
import { useClient } from "@solana/react";
import { useConnectedWallet, useConnect, useWallets } from "@solana/kit-plugin-wallet/react";

import { setActiveWorkspace, walletWorkspaces, type WalletWorkspace } from "../lib/mockWorkspace";
import type { SolanaClient } from "../lib/solana/client";
import { formatWalletAddress } from "../lib/senderProfile";
import { InstallAppButton } from "../components/InstallAppButton";
import { Button, StaavloLogo } from "../components/AppShared";
import { Sun, Moon } from "../components/Icons";
import { MdArrowBack, MdArrowForward, MdCheck, MdQrCode2 } from "react-icons/md";

import "./connect.css";

function notify(message: string, detail = "", kind: "success" | "info" | "error" = "success") {
  window.dispatchEvent(new CustomEvent("gifto:toast", { detail: { message, detail, kind } }));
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
      <div className="cp-shell cp-shell--two-col">
        <aside className="cp-panel cp-panel--compact" aria-label="Payment reassurance">
          <div className="cp-panel-top">
            <StaavloLogo onClick={() => go("/")} dark={dark} />
          </div>

          <div className="cp-panel-center">
            <span className="cp-eyebrow cp-eyebrow--light">Pay from anywhere</span>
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

        <section className="cp-right cp-right--compact" aria-label="Payment choices">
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

          <div className="cp-connect cp-connect--compact">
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
                        <span
                          className={`cp-wallet-icon${wallet?.icon ? " cp-wallet-icon--native" : ""}`}
                          aria-hidden="true"
                        >
                          {workspace === "Solflare" || workspace === "Backpack" ? (
                            workspace[0]
                          ) : failedIcons[workspace] ? (
                            workspace[0]
                          ) : (
                            <img
                              src={iconSrc}
                              alt=""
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
                          <MdArrowForward size={18} className="cp-wallet-arrow" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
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

                <button
                  type="button"
                  className="cp-text-link"
                  onClick={() => setState("not-installed")}
                >
                  Wallet not installed?
                </button>
              </div>
            ) : (
              <div className="cp-other-wallet" role="tabpanel">
                <div className="cp-other-assets">
                  <div className="cp-other-asset">
                    <strong>Bitcoin (BTC)</strong>
                    <span className="cp-soon-pill">Coming soon</span>
                  </div>
                  <div className="cp-other-asset">
                    <strong>Ethereum (ETH)</strong>
                    <span className="cp-soon-pill">Coming soon</span>
                  </div>
                </div>
                <div className="cp-qr-placeholder" aria-label="Deposit QR placeholder">
                  <MdQrCode2 size={64} aria-hidden="true" />
                  <div>
                    <strong>QR &amp; deposit address placeholder</strong>
                    <code>Address appears here once supported — not a live deposit address</code>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
