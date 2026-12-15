import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  if (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches
  ) {
    return true;
  }
  return (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function isIOSDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes("Mac") && (navigator.maxTouchPoints ?? 0) > 1);
}

export function InstallAppButton() {
  const [installAvailable, setInstallAvailable] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState<boolean>(() => isStandalone());

  useEffect(() => {
    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
      setInstallAvailable(true);
    };
    const onAppInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  if (installed) {
    return (
      <span className="install-status" data-testid="install-app-installed">
        Installed
      </span>
    );
  }

  if (isIOSDevice()) {
    return (
      <div className="install-ios-hint">
        <span className="install-ios-hint-text">iOS: tap Share, then “Add to Home Screen”.</span>
        <span className="install-ios-hint-sub">
          Open /connect in Safari if you are inside an in-app webview.
        </span>
      </div>
    );
  }

  if (!installAvailable || !deferredPrompt) {
    return null;
  }

  return (
    <button
      type="button"
      className="install-btn"
      onClick={() => {
        void deferredPrompt.prompt().then(() => setInstallAvailable(false));
      }}
    >
      Install Gifto
    </button>
  );
}
