import type { ReactNode } from "react";
import "./StatusPill.css";

export type PillVariant = "success" | "warning" | "danger" | "neutral";

export interface StatusPillProps {
  variant?: PillVariant;
  children: ReactNode;
}

export function StatusPill({ variant = "neutral", children }: StatusPillProps) {
  return (
    <span className={`gf-pill gf-pill--${variant}`}>
      <span className="gf-pill__dot" aria-hidden="true" />
      {children}
    </span>
  );
}