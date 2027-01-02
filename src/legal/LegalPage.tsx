import { useEffect, useState } from "react";
import { Link } from "react-router";

import { feePercent } from "../lib/claim/constants";
import { StaavloLogo } from "../components/AppShared";
import { Sun, Moon } from "../components/Icons";
import "./legal.css";

const THEME_KEY = "gifto-theme";

export default function LegalPage({ type }: { type: "terms" | "privacy" | "fees" }) {
  const [dark, setDark] = useState(() => {
    try {
      return window.localStorage.getItem(THEME_KEY) === "dark";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
    } catch {
      // Ignore blocked storage.
    }
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  const title =
    type === "terms" ? "Terms of service" : type === "privacy" ? "Privacy policy" : "Fee disclosure";

  const metaTitle =
    type === "terms"
      ? "Staavlo: Terms of Service"
      : type === "privacy"
        ? "Staavlo: Privacy Policy"
        : "Staavlo: Fees";

  useEffect(() => {
    document.title = metaTitle;
  }, [metaTitle]);

  return (
    <main className={`legal-page ${dark ? "dark" : ""}`}>
      <div className="legal-page__topbar">
        <Link to="/" className="legal-page__back">
          Back to home
        </Link>
        <button
          type="button"
          className="legal-page__theme"
          onClick={() => setDark((value) => !value)}
          aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
          aria-pressed={dark}
        >
          {dark ? <Sun size={20} /> : <Moon size={20} />}
        </button>
      </div>

      <article className="legal-page__article">
        <div style={{ marginBottom: 16 }}>
          <StaavloLogo onClick={() => (window.location.href = "/")} dark={dark} />
        </div>
        <span className="legal-page__eyebrow">STAAVLO · LEGAL</span>
        <h1>{title}</h1>

        <nav className="legal-page__links" aria-label="Legal pages">
          <Link to="/terms" aria-current={type === "terms" ? "page" : undefined}>
            Terms
          </Link>
          <Link to="/privacy" aria-current={type === "privacy" ? "page" : undefined}>
            Privacy
          </Link>
          <Link to="/fees" aria-current={type === "fees" ? "page" : undefined}>
            Fees
          </Link>
        </nav>

        {type === "terms" && (
          <div className="legal-copy">
            <p>
              By using Staavlo, you confirm that you are legally able to send the funds and that the
              recipient information you provide is accurate.
            </p>
            <h2>Gift creation</h2>
            <p>
              A gift is created only after you approve the final quote in your connected wallet.
              Unclaimed gifts may be reclaimed after their stated expiry.
            </p>
            <h2>Payouts</h2>
            <p>
              Mobile money payouts depend on the recipient’s network and correct account details.
              Staavlo may pause a payout when checks are required to protect users.
            </p>
            <h2>Fees</h2>
            <p>
              Staavlo’s {feePercent()} service fee and any estimated delivery costs are shown before
              approval and included in your final quote.
            </p>
          </div>
        )}

        {type === "privacy" && (
          <div className="legal-copy">
            <p>Staavlo collects only the information required to create, deliver and support a gift.</p>
            <h2>Information we use</h2>
            <p>
              This can include wallet addresses, recipient names, mobile money numbers, transaction
              references and support messages.
            </p>
            <h2>How it is used</h2>
            <p>
              We use this information to process payouts, prevent misuse, resolve support requests
              and meet legal obligations. We do not sell personal information.
            </p>
            <h2>Your choices</h2>
            <p>
              You may contact support to request access or deletion where applicable. Some
              transaction records must be retained for safety and compliance.
            </p>
          </div>
        )}

        {type === "fees" && (
          <div className="legal-copy">
            <div className="fee-callout">
              <strong>{feePercent()}</strong>
              <span>Staavlo service fee on every gift</span>
            </div>
            <p>
              This fee keeps Staavlo operating, funds payout monitoring and helps us support senders
              and receivers when something goes wrong.
            </p>
            <h2>Other costs</h2>
            <p>
              Conversion, delivery and network costs vary. They are listed separately in the review
              screen before you sign.
            </p>
            <h2>No hidden deductions</h2>
            <p>
              The receiver’s estimated GH¢ amount and the total charged to you are both shown before
              approval.
            </p>
          </div>
        )}
      </article>
    </main>
  );
}