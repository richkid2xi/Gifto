import { useEffect, useState } from "react";
import { Check, X } from "./Icons";
import { promptNativeInstall, usePwaState } from "../lib/pwa";
import { router } from "../app/routes";

export function InstallAppButton({
  variant = "secondary",
  label = "Install app",
}: {
  variant?: "primary" | "secondary";
  label?: string;
}) {
  const { installed, canPrompt, isIOS, inAppWebView } = usePwaState();
  const [iosModalOpen, setIosModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const pathname = typeof window !== "undefined" ? window.location.pathname : "";
  const search = typeof window !== "undefined" ? window.location.search : "";
  const onConnectRoute = pathname.startsWith("/connect");

  if (installed) {
    return (
      <span className="install-status" data-testid="install-app-installed">
        <Check size={14} /> Installed
      </span>
    );
  }

  // On /connect, if neither native prompt nor iOS is available, hide gracefully
  // unless user arrived via ?install=1.
  const searchParams = new URLSearchParams(search);
  const installRequested = searchParams.get("install") === "1";

  if (!isIOS && !canPrompt && onConnectRoute && !installRequested) {
    return null;
  }

  const handleClick = async () => {
    if (isIOS) {
      setIosModalOpen(true);
      return;
    }
    if (canPrompt) {
      setBusy(true);
      try {
        await promptNativeInstall();
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!onConnectRoute) {
      void router.navigate("/connect?install=1");
      return;
    }
    // On /connect?install=1 without native prompt (e.g. desktop Firefox / unsupported browser)
    setIosModalOpen(true);
  };

  return (
    <>
      <button
        type="button"
        className={`button ${variant === "primary" ? "primary" : "secondary"} install-btn`}
        onClick={() => void handleClick()}
        disabled={busy}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="6" y="2" width="12" height="20" rx="2" />
          <path d="M12 18h.01" />
        </svg>
        {busy ? "Opening…" : label}
      </button>

      {iosModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
          onClick={() => setIosModalOpen(false)}
        >
          <div className="modal-card install-guide-modal" onClick={(e) => e.stopPropagation()}>
            <header>
              <div>
                <span className="eyebrow">INSTALL GIFTO</span>
                <h2 id="install-guide-title">
                  {isIOS ? "Add Gifto to your Home Screen" : "Install Gifto"}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close install instructions"
                onClick={() => setIosModalOpen(false)}
              >
                <X size={18} />
              </button>
            </header>
            <div className="modal-body">
              {isIOS ? (
                <ol className="install-steps">
                  {inAppWebView && (
                    <li>
                      <strong>Open in Safari</strong>
                      <span>
                        Tap the browser menu and open <code>/connect</code> in Safari first —
                        in-app browsers cannot install web apps.
                      </span>
                    </li>
                  )}
                  <li>
                    <strong>
                      Tap the Share icon{" "}
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                        <polyline points="16 6 12 2 8 6" />
                        <line x1="12" y1="2" x2="12" y2="15" />
                      </svg>
                    </strong>
                    <span>
                      Find the Share button in Safari’s bottom bar (or top-right on iPad).
                    </span>
                  </li>
                  <li>
                    <strong>Tap “Add to Home Screen”</strong>
                    <span>
                      Gifto opens directly into <code>/connect</code> as a standalone app.
                    </span>
                  </li>
                </ol>
              ) : (
                <p className="install-fallback-note">
                  Use your browser’s <strong>Install app</strong> or{" "}
                  <strong>Add to Home screen</strong> menu option while on <code>/connect</code> to
                  install Gifto.
                </p>
              )}
              <div className="install-guide-actions">
                {!onConnectRoute && (
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => {
                      setIosModalOpen(false);
                      void router.navigate("/connect");
                    }}
                  >
                    Go to /connect
                  </button>
                )}
                <button
                  type="button"
                  className="button primary"
                  onClick={() => setIosModalOpen(false)}
                >
                  Got it
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function InstallPromptBanner() {
  const { installed, canPrompt, isIOS } = usePwaState();
  const [dismissed, setDismissed] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.sessionStorage.getItem("gifto:install-banner-dismissed") === "1";
  });

  const visible = !installed && !dismissed && (canPrompt || isIOS);

  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => {
      window.sessionStorage.setItem("gifto:install-banner-dismissed", "1");
      setDismissed(true);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [visible]);

  if (!visible) {
    return null;
  }

  return (
    <div className="install-toast-banner" role="region" aria-label="Install Gifto">
      <div className="install-toast-copy">
        <strong>Install Gifto</strong>
        <span>Open straight into your wallet hub from your home screen.</span>
      </div>
      <div className="install-toast-actions">
        <InstallAppButton variant="primary" label="Install" />
        <button
          type="button"
          className="install-toast-close"
          aria-label="Dismiss install notification"
          onClick={() => {
            window.sessionStorage.setItem("gifto:install-banner-dismissed", "1");
            setDismissed(true);
          }}
        >
          <X size={15} />
        </button>
      </div>
    </div>
  );
}
