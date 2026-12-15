import { useEffect, useState } from "react";

type PushStatus = "unsupported" | "default" | "granted" | "denied" | "loading" | "error";

function isIOSDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes("Mac") && (navigator.maxTouchPoints ?? 0) > 1);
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

export function PushNotifications() {
  const [permission, setPermission] = useState<PushStatus>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refreshPermission = async () => {
    if (
      !("Notification" in window) ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window)
    ) {
      setPermission("unsupported");
      return;
    }
    try {
      const perm = Notification.permission;
      setPermission(perm);
    } catch {
      setPermission("unsupported");
    }
  };

  useEffect(() => {
    void refreshPermission();
  }, []);

  const enablePush = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (!("Notification" in window)) {
        setPermission("unsupported");
        setError("Push notifications are not supported on this device.");
        return;
      }
      if ("granted" !== Notification.permission && "default" === Notification.permission) {
        // eslint-disable-next-line no-alert
        const result = await Notification.requestPermission();
        if (result !== "granted") {
          setPermission(result);
          if (result === "denied") {
            setError(
              "Notification permission was denied. You can re-enable it in your browser settings.",
            );
          }
          return;
        }
      } else if (Notification.permission === "denied") {
        setPermission("denied");
        setError("Notifications are blocked. Enable them in your browser or device settings.");
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/connect" });
      await navigator.serviceWorker.ready;
      const statusRes = await fetch("/api/push/status")
        .then((r) => r.json())
        .catch(() => null);
      const publicKey = statusRes?.publicKey;
      if (!publicKey) {
        setPermission("unsupported");
        setError("Push is not configured on the server yet.");
        return;
      }
      const existing = await reg.pushManager.getSubscription();
      let sub = existing;
      if (!sub) {
        // subscribe with VAPID public key
        const key = urlSafeKeyToUint8Array(publicKey);
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      }
      const json = sub.toJSON();
      await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(json),
      });
      setPermission("granted");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not enable push notifications.");
      setPermission("error");
    } finally {
      setBusy(false);
    }
  };

  const disablePush = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const reg = await navigator.serviceWorker.getRegistration("/connect");
      if (reg) {
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          await fetch("/api/push/subscribe", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(sub.toJSON()),
          }).catch(() => null);
          await sub.unsubscribe();
        }
      }
      setPermission("default");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not disable push notifications.");
    } finally {
      setBusy(false);
    }
  };

  if (permission === "loading") {
    return <p className="inline-warning">Loading notification status…</p>;
  }

  if (permission === "unsupported") {
    if (isIOSDevice() && !isStandalone()) {
      return (
        <p className="inline-warning">
          Install Gifto first (Share → Add to Home Screen), then tap Enable notifications here.
        </p>
      );
    }
    return <p className="inline-warning">Push notifications are not supported in this browser.</p>;
  }

  return (
    <div className="push-settings">
      <p className="push-settings-desc">
        Get notified when a gift is claimed or a payout completes. We only ask when you tap a button
        — never automatically on load.
      </p>
      {permission === "granted" ? (
        <div className="push-actions">
          <span className="push-status-ok">Notifications enabled</span>
          <button type="button" className="btn-secondary" onClick={disablePush} disabled={busy}>
            {busy ? "Disabling…" : "Disable"}
          </button>
        </div>
      ) : (
        <div className="push-actions">
          <button type="button" className="btn-primary" onClick={enablePush} disabled={busy}>
            {busy ? "Enabling…" : "Enable notifications"}
          </button>
          {permission === "denied" && (
            <span className="push-status-denied">
              Permission denied — enable it in browser settings.
            </span>
          )}
        </div>
      )}
      {error && (
        <p className="inline-warning" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function urlSafeKeyToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
