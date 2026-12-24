import type { ReactNode } from "react";
import "./SectionHeading.css";

export interface SectionHeadingProps {
  eyebrow?: string;
  title: string;
  text?: string;
  reveal?: boolean;
  children?: ReactNode;
}

export function SectionHeading({ eyebrow, title, text, reveal, children }: SectionHeadingProps) {
  return (
    <header className="gf-section-heading" data-gf-reveal={reveal ? "fade" : undefined}>
      {eyebrow && <span className="gf-section-heading__eyebrow">{eyebrow}</span>}
      <h2 className="gf-section-heading__title">{title}</h2>
      {text && <p className="gf-section-heading__text">{text}</p>}
      {children}
    </header>
  );
}