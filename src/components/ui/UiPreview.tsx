import { Button } from "./Button";
import { Card } from "./Card";
import { Field } from "./Field";
import { StatusPill } from "./StatusPill";
import { SectionHeading } from "./SectionHeading";
import "../styles/tokens.css";

function Sample() {
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <SectionHeading eyebrow="Preview" title="Shared UI components" text="Light and dark, using gf- tokens." />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <Button variant="primary">Primary</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="primary" loading>
          Loading
        </Button>
        <Button variant="secondary" disabled>
          Disabled
        </Button>
      </div>
      <Card title="Card">Card body text using gf- tokens.</Card>
      <Field label="Email" placeholder="you@example.com" hint="We never share your email." />
      <Field label="Error" placeholder="bad" error="This field is required." />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <StatusPill variant="success">Success</StatusPill>
        <StatusPill variant="warning">Warning</StatusPill>
        <StatusPill variant="danger">Danger</StatusPill>
        <StatusPill variant="neutral">Neutral</StatusPill>
      </div>
      <div style={{ display: "grid", gap: 4 }}>
        <span style={{ fontFamily: "var(--gf-font-body)" }}>GH¢0123456789 (DM Sans)</span>
        <span style={{ fontFamily: "var(--gf-font-heading)" }}>GH¢0123456789 (Manrope)</span>
        <span style={{ fontFamily: "var(--gf-font-accent)", fontStyle: "italic", fontWeight: 600 }}>
          GH¢0123456789 (Kanit italic)
        </span>
      </div>
    </div>
  );
}

export default function UiPreview() {
  return (
    <main style={{ padding: 24, display: "grid", gap: 24, gridTemplateColumns: "1fr 1fr" }}>
      <div style={{ background: "var(--gf-bg)", color: "var(--gf-text)", padding: 16, borderRadius: 12 }}>
        <Sample />
      </div>
      <div
        className="dark"
        style={{ background: "var(--gf-bg)", color: "var(--gf-text)", padding: 16, borderRadius: 12 }}
      >
        <Sample />
      </div>
    </main>
  );
}