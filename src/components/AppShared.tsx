import { useEffect, type ReactNode } from "react";
import { Gift, Moon, Sun, X } from "./Icons";

export function Logo({ onClick }: { onClick?: () => void }) {
  return (
    <button className="logo" onClick={onClick} aria-label="Staavlo home">
      <span className="logo-mark">
        <Gift size={17} />
      </span>
      Staavlo
    </button>
  );
}

export function StaavloLogo({ onClick, dark }: { onClick?: () => void; dark?: boolean }) {
  const isDark =
    dark ??
    (typeof document !== "undefined" &&
      document.documentElement.classList.contains("dark"));
  const markSrc = isDark ? "/staavlo-mark-light.svg" : "/staavlo-mark.svg";
  return (
    <button className="logo" onClick={onClick} aria-label="Staavlo home">
      <span className="logo-mark">
        <img src={markSrc} alt="" />
      </span>
      Staavlo
    </button>
  );
}

export function MenuIcon({ open }: { open: boolean }) {
  return (
    <span className={`gf-burger${open ? " is-open" : ""}`} aria-hidden="true">
      <span className="gf-burger__bar" />
      <span className="gf-burger__bar" />
      <span className="gf-burger__bar" />
    </span>
  );
}

export function Button({
  children,
  kind = "primary",
  className = "",
  onClick,
  disabled,
}: {
  children: ReactNode;
  kind?: "primary" | "secondary" | "ghost" | "mint";
  className?: string;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button className={`button ${kind} ${className}`} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

export function Modal({
  title,
  eyebrow,
  children,
  onClose,
  footer,
  dismissible = true,
}: {
  title: string;
  eyebrow?: string;
  children: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
  dismissible?: boolean;
}) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => dismissible && event.key === "Escape" && onClose();
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [dismissible, onClose]);
  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => dismissible && event.target === event.currentTarget && onClose()}
    >
      <section className="modal-card" role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <div>
            {eyebrow && <span className="eyebrow">{eyebrow}</span>}
            <h2>{title}</h2>
          </div>
          {dismissible && (
            <button onClick={onClose} aria-label="Close">
              <X />
            </button>
          )}
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </section>
    </div>
  );
}

export function HealthBadge({ health }: { health: "Liquid" | "Thin" | "Risky" }) {
  return <span className={`health health-${health.toLowerCase()}`}>{health}</span>;
}

export function Money({
  value,
  token,
  large = false,
}: {
  value: number | string;
  token?: string;
  large?: boolean;
}) {
  return (
    <div className={`money ${large ? "money-large" : ""}`}>
      <strong>GH¢{typeof value === "number" ? value.toLocaleString() : value}</strong>
      {token && <small>{token}</small>}
    </div>
  );
}

export function ThemeButton({ dark, setDark }: { dark: boolean; setDark: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Dark mode"
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      className="theme-switch"
      onClick={() => setDark(!dark)}
    >
      <span className="theme-switch__track" aria-hidden="true">
        <span className="theme-switch__knob" />
        <span className="theme-switch__icon theme-switch__icon--sun">
          <Sun size={13} />
        </span>
        <span className="theme-switch__icon theme-switch__icon--moon">
          <Moon size={13} />
        </span>
      </span>
    </button>
  );
}