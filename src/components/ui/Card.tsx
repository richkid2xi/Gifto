import type { ReactNode } from "react";
import "./Card.css";

export interface CardProps {
  title?: string;
  icon?: ReactNode;
  children: ReactNode;
}

export function Card({ title, icon, children }: CardProps) {
  return (
    <section className="gf-card">
      {icon && (
        <span className="gf-card__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      {title && <h3 className="gf-card__title">{title}</h3>}
      <div className="gf-card__body">{children}</div>
    </section>
  );
}