import { useEffect, useState } from "react";

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let initialized = false;
let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedState = false;
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  if (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches
  ) {
    return true;
  }
  return (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function isIOSDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes("Mac") && (navigator.maxTouchPoints ?? 0) > 1);
}

export function isInAppWebView(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /FBAN|FBAV|Instagram|WhatsApp|Line|Twitter|Snapchat|MicroMessenger/i.test(ua);
}

export function initPwaInstallListeners() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  installedState = isStandalone();

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    installedState = true;
    notifyListeners();
  });

  if (typeof window.matchMedia === "function") {
    const media = window.matchMedia("(display-mode: standalone)");
    media.addEventListener?.("change", (event) => {
      if (event.matches) {
        installedState = true;
        deferredPrompt = null;
        notifyListeners();
      }
    });
  }
}

export async function promptNativeInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  if (!deferredPrompt) return "unavailable";
  const promptEvent = deferredPrompt;
  deferredPrompt = null;
  notifyListeners();
  await promptEvent.prompt();
  const choice = await promptEvent.userChoice;
  if (choice.outcome === "accepted") {
    installedState = true;
    notifyListeners();
  }
  return choice.outcome;
}

export function usePwaState() {
  const [, setTick] = useState(0);

  useEffect(() => {
    initPwaInstallListeners();
    const update = () => setTick((t) => t + 1);
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);

  return {
    installed: installedState || isStandalone(),
    canPrompt: Boolean(deferredPrompt),
    isIOS: isIOSDevice(),
    inAppWebView: isInAppWebView(),
  };
}
