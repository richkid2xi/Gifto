import { useEffect, useRef, useState } from "react";
import { Check, X } from "../../components/Icons";

export type ToastKind = "success" | "info" | "error";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  /** Toasts with the same key replace each other instead of stacking. */
  key?: string;
  duration?: number;
  action?: ToastAction;
  onDismiss?: () => void;
}

interface ToastPayload extends ToastOptions {
  message: string;
  detail?: string;
  kind?: ToastKind;
}

interface ToastItem {
  id: number;
  message: string;
  detail: string;
  kind: ToastKind;
  key?: string;
  duration: number;
  action?: ToastAction;
  onDismiss?: () => void;
}

export const TOAST_DURATION: Record<ToastKind, number> = {
  success: 4000,
  info: 5000,
  error: 7000,
};

const MAX_VISIBLE = 2;

/** Send one toast into the single auto-dismissing queue. */
export function notify(
  message: string,
  detail = "",
  kind: ToastKind = "success",
  options: ToastOptions = {},
): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<ToastPayload>("gifto:toast", {
      detail: { message, detail, kind, ...options },
    }),
  );
}

/** Remove visible toasts. Filter by kind when given. */
export function clearToasts(kind?: ToastKind): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<{ kind?: ToastKind }>("gifto:toast-clear", { detail: { kind } }));
}

let toastSequence = 0;

function ToastCard({ toast, onClose }: { toast: ToastItem; onClose: (id: number) => void }) {
  const remaining = useRef(toast.duration);
  const started = useRef(0);
  const timer = useRef<number | null>(null);
  const [paused, setPaused] = useState(false);
  const dismissRef = useRef(toast.onDismiss);
  dismissRef.current = toast.onDismiss;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (paused) {
      if (timer.current !== null) {
        window.clearTimeout(timer.current);
        timer.current = null;
        remaining.current = Math.max(0, remaining.current - (Date.now() - started.current));
      }
      return;
    }
    started.current = Date.now();
    timer.current = window.setTimeout(() => {
      timer.current = null;
      dismissRef.current?.();
      closeRef.current(toast.id);
    }, remaining.current);
    return () => {
      if (timer.current !== null) {
        window.clearTimeout(timer.current);
        timer.current = null;
      }
    };
  }, [paused, toast.id]);

  const close = () => {
    dismissRef.current?.();
    closeRef.current(toast.id);
  };

  return (
    <div
      className={`system-toast toast-${toast.kind}${paused ? " is-paused" : ""}`}
      role={toast.kind === "error" ? "alert" : "status"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <span>{toast.kind === "error" ? <X /> : <Check />}</span>
      <div>
        <strong>{toast.message}</strong>
        {toast.detail && <small>{toast.detail}</small>}
        {toast.action && (
          <button
            type="button"
            className="system-toast-action"
            onClick={() => {
              toast.action?.onClick();
              close();
            }}
          >
            {toast.action.label}
          </button>
        )}
      </div>
      <button type="button" aria-label="Dismiss notification" onClick={close}>
        <X />
      </button>
    </div>
  );
}

export function ToastViewport() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    const onToast = (event: Event) => {
      const payload = (event as CustomEvent<ToastPayload>).detail;
      if (!payload?.message) return;
      const kind = payload.kind ?? "success";
      const item: ToastItem = {
        id: ++toastSequence,
        message: payload.message,
        detail: payload.detail ?? "",
        kind,
        key: payload.key,
        duration: payload.duration ?? TOAST_DURATION[kind],
        action: payload.action,
        onDismiss: payload.onDismiss,
      };
      setToasts((current) => {
        const withoutDuplicate = current.filter(
          (toast) =>
            toast.id !== item.id &&
            !(item.key && toast.key === item.key) &&
            !(toast.message === item.message && toast.kind === item.kind),
        );
        return [...withoutDuplicate.slice(-(MAX_VISIBLE - 1)), item];
      });
    };
    const onClear = (event: Event) => {
      const kind = (event as CustomEvent<{ kind?: ToastKind }>).detail?.kind;
      if (!kind) {
        setToasts([]);
        return;
      }
      setToasts((current) => current.filter((toast) => toast.kind !== kind));
    };
    window.addEventListener("gifto:toast", onToast);
    window.addEventListener("gifto:toast-clear", onClear);
    return () => {
      window.removeEventListener("gifto:toast", onToast);
      window.removeEventListener("gifto:toast-clear", onClear);
    };
  }, []);

  return (
    <div className="toast-viewport" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <ToastCard
          key={toast.id}
          toast={toast}
          onClose={(id) => setToasts((current) => current.filter((item) => item.id !== id))}
        />
      ))}
    </div>
  );
}
