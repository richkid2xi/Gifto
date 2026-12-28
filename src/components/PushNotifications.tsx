import { useEffect, useState } from "react";
import { Bell, Check } from "./Icons";
import { isIOSDevice, isStandalone } from "../lib/pwa";

type PushStatus = "unsupported" | "default" | "granted" | "denied" | "loading" | "error";

export function PushNotifications() {
  const [permission, setPermission] = useState<PushStatus>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refreshPermission = async () => {
    if (
      typeof window === "undefined" ||
      !("Notification" in window) ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window)
    ) {
      setPermission("unsupported");
      return;
    }
    try {
      setPermission(Notification.permission);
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
      if (Notification.permission === "default") {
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
        setError("Push alerts are not configured on the server yet.");
        return;
      }
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlSafeKeyToUint8Array(publicKey),
        });
      }
      await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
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
    return <p className="push-note">Checking notification status…</p>;
  }

  if (permission === "unsupported") {
    if (isIOSDevice() && !isStandalone()) {
      return (
        <p className="push-note">
          On iPhone/iPad, install Staavlo first (Share → Add to Home Screen), then open the installed
          app to enable push alerts.
        </p>
      );
    }
    return <p className="push-note">Push notifications are not supported in this browser.</p>;
  }

  return (
    <div className="push-settings">
      <p className="push-settings-desc">
        Get notified when a gift is claimed or a Mobile Money payout completes.
      </p>
      {permission === "granted" ? (
        <div className="push-actions">
          <span className="push-status-ok">
            <Check size={14} /> Notifications enabled
          </span>
          <button
            type="button"
            className="button secondary"
            onClick={() => void disablePush()}
            disabled={busy}
          >
            {busy ? "Disabling…" : "Disable"}
          </button>
        </div>
      ) : (
        <div className="push-actions">
          <button
            type="button"
            className="button primary"
            onClick={() => void enablePush()}
            disabled={busy}
          >
            <Bell size={15} />
            {busy ? "Enabling…" : "Enable notifications"}
          </button>
          {permission === "denied" && (
            <span className="push-status-denied">
              Blocked in browser settings — allow notifications to enable alerts.
            </span>
          )}
        </div>
      )}
      {error && (
        <p className="push-error" role="alert">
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
