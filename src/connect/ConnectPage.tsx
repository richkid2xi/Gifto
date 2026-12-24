import { useEffect, useRef, useState } from "react";
import { useClient } from "@solana/react";
import { useConnectedWallet, useConnect, useWallets } from "@solana/kit-plugin-wallet/react";

import { setActiveWorkspace, walletWorkspaces, type WalletWorkspace } from "../lib/mockWorkspace";
import type { SolanaClient } from "../lib/solana/client";
import { formatWalletAddress } from "../lib/senderProfile";
import { InstallAppButton } from "../components/InstallAppButton";
import { Logo, Button } from "../components/AppShared";
import { MdArrowBack, MdArrowForward } from "react-icons/md";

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
  const [imageLoaded, setImageLoaded] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    if (imageRef.current?.complete && imageRef.current.naturalWidth > 0) {
      setImageLoaded(true);
    }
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

  const statusMessage =
    state === "connecting"
      ? "Connecting to your wallet. Approve the request in the wallet app."
      : state === "not-installed"
        ? "This wallet was not detected. Install or enable it, then refresh this page."
        : state === "error"
          ? "The wallet did not connect. Check the wallet request and try again."
          : connectedWallet
            ? `Connected: ${formatWalletAddress(connectedWallet.account.address)}`
            : "";

  return (
    <main className={`cp-page ${dark ? "dark" : ""}`}>
      <div className="cp-shell">
        <aside className="cp-panel" aria-label="Why connect a wallet">
          <div className="cp-panel-top">
            <Logo onClick={() => go("/")} />
          </div>

          <div className="cp-panel-media">
            <img
              ref={imageRef}
              className={`cp-panel-image${imageLoaded ? " is-loaded" : ""}`}
              src="/gift-hands.png"
              alt="Two hands exchanging a wrapped gift"
              onLoad={() => setImageLoaded(true)}
            />
          </div>

          <div className="cp-panel-bottom">
            <h2>
              Send a gift.
              <br />
              They get <span className="cp-cedis">cedis</span>, not crypto.
            </h2>
            <ul className="cp-trust-list">
              <li>
                <strong>No wallet for the receiver</strong>
                <span>A mobile money number is all they need.</span>
              </li>
              <li>
                <strong>Fees shown before you sign</strong>
                <span>See the cost before anything leaves your wallet.</span>
              </li>
            </ul>
          </div>
        </aside>

        <section className="cp-right" aria-labelledby="cp-title">
          <header className="cp-topbar">
            <button type="button" className="cp-back-link" onClick={() => go("/")}>
              <MdArrowBack size={18} aria-hidden="true" />
              <span>Back to home</span>
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={dark}
              aria-label="Toggle dark theme"
              className={`cp-theme-switch${dark ? " is-dark" : ""}`}
              onClick={() => setDark(!dark)}
            >
              <span className="cp-theme-switch__thumb" />
            </button>
          </header>

          <div className="cp-connect">
            <span className="cp-eyebrow">Let's begin</span>
            <h1 id="cp-title">Connect your wallet to start gifting</h1>
            <p className="cp-lead">
              Choose the wallet you already use. It stays in your control.
            </p>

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
                      {failedIcons[workspace] ? (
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

            {statusMessage && (
              <div className="cp-status" role="status" aria-live="polite">
                {statusMessage}
              </div>
            )}

            {state === "not-installed" && (
              <div className="cp-message cp-message--error">
                This wallet was not detected. Install or enable it, then refresh this page.
              </div>
            )}

            {state === "error" && (
              <div className="cp-message cp-message--error">
                <p>The wallet did not connect. Check the wallet request and try again.</p>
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

            <button type="button" className="cp-text-link" onClick={() => setState("not-installed")}>
              Don't have a wallet?
            </button>

            <div className="cp-note-box">
              <strong>Receiving a gift?</strong> You don't need a wallet. Open the private link you
              were sent.
            </div>

            <div className="cp-install-row">
              <InstallAppButton label="Install Gifto app" />
            </div>

            <p className="cp-devnet">Test version on Solana Devnet. No real money moves.</p>
          </div>
        </section>
      </div>
    </main>
  );
}