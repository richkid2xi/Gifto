import { useEffect, useRef, useState } from "react";
import { useClient } from "@solana/react";
import { useConnectedWallet, useConnect, useWallets } from "@solana/kit-plugin-wallet/react";

import { setActiveWorkspace, walletWorkspaces, type WalletWorkspace } from "../lib/mockWorkspace";
import type { SolanaClient } from "../lib/solana/client";
import { formatWalletAddress } from "../lib/senderProfile";
import { InstallAppButton } from "../components/InstallAppButton";
import { Button, StaavloLogo } from "../components/AppShared";
import { Sun, Moon } from "../components/Icons";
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
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [ready, setReady] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const imageRef = useRef<HTMLImageElement>(null);
  const finishedRef = useRef(false);
  const lastRef = useRef(performance.now());
  const accRef = useRef(0);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, []);

  useEffect(() => {
    if (imageRef.current?.complete && imageRef.current.naturalWidth > 0) {
      setImageLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (reducedMotion) {
      setElapsed(3.6);
      finishedRef.current = true;
      return;
    }
    if (!imageLoaded) return;
    const timer = window.setTimeout(() => setReady(true), 700);
    return () => window.clearTimeout(timer);
  }, [imageLoaded, reducedMotion]);

  useEffect(() => {
    if (reducedMotion) return;
    if (!ready) return;
    let rafId = 0;
    const tick = (now: number) => {
      if (finishedRef.current) return;
      accRef.current += (now - lastRef.current) / 1000;
      if (accRef.current >= 3.6) {
        accRef.current = 3.6;
        finishedRef.current = true;
      }
      setElapsed(accRef.current);
      lastRef.current = now;
      if (!finishedRef.current) rafId = requestAnimationFrame(tick);
    };
    lastRef.current = performance.now();
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [ready]);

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
            <StaavloLogo onClick={() => go("/")} dark={dark} />
          </div>

          <div className="cp-panel-media">
            <div className="cp-phone-stage">
              <img
                ref={imageRef}
                className={`cp-panel-image${imageLoaded ? " is-loaded" : ""}`}
                src="/connect-hand.png"
                alt="A hand holding a smartphone"
                width={1427}
                height={1695}
                onLoad={() => setImageLoaded(true)}
              />
              <div
                className={`cp-phone-screen${imageLoaded ? " is-loaded" : ""}`}
                aria-hidden="true"
                role="presentation"
              >
                {(() => {
                  const e = elapsed;
                  const sendActive = e < 1.5;
                  const pressActive = e >= 1.2 && e < 1.5;
                  const sendingActive = e >= 1.5 && e < 3.2;
                  const finalActive = e >= 3.2;
                  const progress = sendingActive
                    ? Math.min(1, Math.max(0, (e - 1.5) / 1.7))
                    : e >= 3.2
                      ? 1
                      : 0;
                  const fadeItem = (threshold: number): React.CSSProperties => ({
                    opacity: e >= threshold ? 1 : 0,
                    transform: e >= threshold ? "translateY(0)" : "translateY(4cqw)",
                    transition: "opacity 0.25s ease, transform 0.25s ease",
                  });
                  return (
                    <>
                      <div
                        className={`cp-layer cp-layer--send ${
                          sendActive ? "is-active" : ""
                        }`}
                      >
                        <div className="cp-brand">
                          <img
                            src="/staavlo-mark.svg"
                            alt=""
                            className="cp-mark"
                            aria-hidden="true"
                          />
                          <span>Staavlo</span>
                        </div>
                        <div className="cp-send-middle">
                          <div className="cp-amount">GH¢350.00</div>
                          <div className="cp-to">To Ama</div>
                        </div>
                        <button
                          type="button"
                          tabIndex={-1}
                          className={`cp-btn ${pressActive ? "is-pressed" : ""}`}
                        >
                          Send
                          <span className="cp-ripple" aria-hidden="true" />
                        </button>
                      </div>

                      <div
                        className={`cp-layer cp-layer--sending ${
                          sendingActive ? "is-active" : ""
                        }`}
                      >
                        <div className="cp-ring" aria-hidden="true" />
                        <div className="cp-sending">Sending…</div>
                        <div className="cp-progress" aria-hidden="true">
                          <div
                            className="cp-progress__fill"
                            style={{ width: `${progress * 100}%` }}
                          />
                        </div>
                      </div>

                      <div
                        className={`cp-layer cp-layer--final ${
                          finalActive ? "is-active" : ""
                        }`}
                      >
                        <div className="cp-final-group">
                          <div className="cp-circle">
                            <svg
                              viewBox="0 0 24 24"
                              className="cp-tick-svg"
                              aria-hidden="true"
                            >
                              <path
                                d="M7 12.5l3.2 3.2L17 9"
                                className="cp-tick-mark"
                              />
                            </svg>
                          </div>
                          <div className="cp-status" style={fadeItem(3.2)}>
                            Payment made
                          </div>
                          <div className="cp-amount" style={fadeItem(3.3)}>
                            GH¢350.00
                          </div>
                          <div className="cp-to" style={fadeItem(3.4)}>
                            From Kofi
                          </div>
                          <div className="cp-method" style={fadeItem(3.5)}>
                            Mobile money
                          </div>
                        </div>
                        <button
                          type="button"
                          tabIndex={-1}
                          className="cp-btn"
                          style={fadeItem(3.6)}
                        >
                          Done
                        </button>
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>

          <div className="cp-panel-bottom">
            <h2>
              Send stablecoins,
              <br />
              they receive local money.
            </h2>
            <ul className="cp-trust-list">
              <li>
                <strong>No wallet for the receiver</strong>
                <span>A mobile money number is all they need.</span>
              </li>
              <li>
                <strong>You approve every transfer</strong>
                <span>Nothing leaves your wallet until you approve it.</span>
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
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              className="cp-theme-toggle"
              onClick={() => setDark(!dark)}
            >
              {dark ? <Sun size={22} /> : <Moon size={22} />}
            </button>
          </header>

          <div className="cp-connect">
            <span className="cp-eyebrow">Let's begin</span>
            <h1 id="cp-title">Connect your wallet to start sending</h1>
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
              <strong>Receiving money?</strong> You don't need a wallet. Open the private link you
              were sent.
            </div>

            <div className="cp-install-row">
              <InstallAppButton label="Install Staavlo app" />
            </div>

            <p className="cp-devnet">Test version on Solana Devnet. No real money moves.</p>
          </div>
        </section>
      </div>
    </main>
  );
}