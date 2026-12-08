import { createBrowserRouter, Link } from "react-router";
import LegacyApp from "../App";
import { Gift } from "../components/Icons";
import { feePercent } from "../lib/claim/constants";

function LegalLogo() {
  return (
    <Link to="/" className="logo">
      <span className="logo-mark">
        <Gift />
      </span>
      Gifto
    </Link>
  );
}

function LegalPage({ type }: { type: "terms" | "privacy" | "fees" }) {
  const title =
    type === "terms"
      ? "Terms of service"
      : type === "privacy"
        ? "Privacy policy"
        : "Fee disclosure";
  return (
    <main className="legal-page">
      <header>
        <LegalLogo />
        <Link to="/">Back to Gifto</Link>
      </header>
      <article>
        <span className="eyebrow">GIFTO · LEGAL</span>
        <h1>{title}</h1>
        {type === "terms" && (
          <div className="legal-copy">
            <p>
              By using Gifto, you confirm that you are legally able to send the funds and that the
              recipient information you provide is accurate.
            </p>
            <h3>Gift creation</h3>
            <p>
              A gift is created only after you approve the final quote in your connected wallet.
              Unclaimed gifts may be reclaimed after their stated expiry.
            </p>
            <h3>Payouts</h3>
            <p>
              Mobile money payouts depend on the recipient’s network and correct account details.
              Gifto may pause a payout when checks are required to protect users.
            </p>
            <h3>Fees</h3>
            <p>
              Gifto’s {feePercent()} service fee and any estimated delivery costs are shown before
              approval and included in your final quote.
            </p>
          </div>
        )}
        {type === "privacy" && (
          <div className="legal-copy">
            <p>
              Gifto collects only the information required to create, deliver and support a gift.
            </p>
            <h3>Information we use</h3>
            <p>
              This can include wallet addresses, recipient names, mobile money numbers, transaction
              references and support messages.
            </p>
            <h3>How it is used</h3>
            <p>
              We use this information to process payouts, prevent misuse, resolve support requests
              and meet legal obligations. We do not sell personal information.
            </p>
            <h3>Your choices</h3>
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
              <span>Gifto service fee on every gift</span>
            </div>
            <p>
              This fee keeps Gifto operating, funds payout monitoring and helps us support senders
              and receivers when something goes wrong.
            </p>
            <h3>Other costs</h3>
            <p>
              Conversion, delivery and network costs vary. They are listed separately in the review
              screen before you sign.
            </p>
            <h3>No hidden deductions</h3>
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

export const router = createBrowserRouter([
  {
    path: "/claim/:giftId/*",
    lazy: async () => {
      const { default: ClaimExperience } = await import("../claim/ClaimExperience");
      return { Component: ClaimExperience };
    },
  },
  { path: "/terms", element: <LegalPage type="terms" /> },
  { path: "/privacy", element: <LegalPage type="privacy" /> },
  { path: "/fees", element: <LegalPage type="fees" /> },
  { path: "*", Component: LegacyApp },
]);
