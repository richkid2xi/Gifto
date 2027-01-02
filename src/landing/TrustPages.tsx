import { useEffect, useRef, useState, type FormEvent } from "react";
import { MdArrowForward, MdCheck, MdOpenInNew, MdSecurity, MdWarning } from "react-icons/md";
import { useClient } from "@solana/react";
import { useConnectedWallet } from "@solana/kit-plugin-wallet/react";
import { Button, MenuIcon, StaavloLogo, ThemeButton } from "../components/AppShared";
import { InstallAppButton } from "../components/InstallAppButton";
import { readSenderDisplayName } from "../lib/senderProfile";
import { type SolanaClient } from "../lib/solana/client";
import LegalModal from "../legal/LegalModal";
import { HeroGridTrail } from "./HeroGridTrail";
import { SiteFooter } from "./SiteFooter";
import "./landing.css";

const ESCROW_PROGRAM_ID =
  (import.meta.env.VITE_SOLANA_ESCROW_PROGRAM_ID as string | undefined) ||
  "Fxs1kvBWrbb12Kx4gYXoBf697JPDPRWY8HhB6xfZFMjA";

function TrustShell({
  go,
  dark,
  setDark,
  eyebrow,
  title,
  intro,
  children,
}: {
  go: (to: string) => void;
  dark: boolean;
  setDark: (v: boolean) => void;
  eyebrow: string;
  title: string;
  intro: string;
  children: React.ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [legal, setLegal] = useState<"terms" | "privacy" | "fees" | null>(null);
  const [scrolled, setScrolled] = useState(() => window.scrollY > 10);
  const headerRef = useRef<HTMLElement>(null);
  const client = useClient<SolanaClient>();
  const connectedWallet = useConnectedWallet(client);
  const walletAddress = connectedWallet?.account.address;
  const authenticated = Boolean(walletAddress);
  const accountName = walletAddress
    ? readSenderDisplayName(walletAddress) || connectedWallet?.wallet.name || ""
    : "";
  const avatarInitial = accountName.trim().charAt(0).toUpperCase() || "S";

  useEffect(() => {
    document.body.classList.toggle("gf-mobile-menu-open", menuOpen);
    document.body.style.overflow = menuOpen ? "hidden" : "";
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    const onClick = (event: MouseEvent) => {
      if (!headerRef.current) return;
      if (!headerRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, [menuOpen]);

  useEffect(() => {
    return () => {
      document.body.classList.remove("gf-mobile-menu-open");
      document.body.style.overflow = "";
    };
  }, []);

  useEffect(() => {
    const closeOnDesktop = () => {
      if (window.innerWidth >= 1024) setMenuOpen(false);
    };
    closeOnDesktop();
    window.addEventListener("resize", closeOnDesktop, { passive: true });
    return () => window.removeEventListener("resize", closeOnDesktop);
  }, []);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      const y = window.scrollY;
      setScrolled((current) => {
        if (!current && y > 10) return true;
        if (current && y < 4) return false;
        return current;
      });
    };
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <main className={`site gf-trust-page ${dark ? "dark" : ""}`}>
      <header
        ref={headerRef}
        className={`gf-header ${scrolled ? "gf-header--scrolled" : ""} ${menuOpen ? "gf-header--open" : ""}`}
      >
        <div className="gf-header__inner container">
          <StaavloLogo onClick={() => go("/")} dark={dark} />
          <nav className={`gf-header__pill ${menuOpen ? "gf-header__pill--open" : ""}`} aria-label="Primary">
            <a href="/people" onClick={(e) => { e.preventDefault(); setMenuOpen(false); go("/people"); }}>For people</a>
            <a href="/business" onClick={(e) => { e.preventDefault(); setMenuOpen(false); go("/business"); }}>For businesses</a>
            <a href="/coverage" onClick={(e) => { e.preventDefault(); setMenuOpen(false); go("/coverage"); }}>Coverage</a>
            <a href="/help" onClick={(e) => { e.preventDefault(); setMenuOpen(false); go("/help"); }}>Help</a>
          </nav>
          <div className="gf-header__actions">
            <ThemeButton dark={dark} setDark={setDark} />
            {authenticated ? (
              <a
                href="/app"
                className="gf-avatar-link gf-header__account"
                aria-label="Open dashboard"
                onClick={(e) => { e.preventDefault(); go("/app"); }}
              >
                <span className="gf-avatar-link__circle" aria-hidden="true">{avatarInitial}</span>
              </a>
            ) : (
              <Button className="gf-header__cta" onClick={() => go("/connect")}>
                Launch app <MdArrowForward size={16} />
              </Button>
            )}
            <button
              className="gf-header__menu"
              onClick={(event) => {
                event.stopPropagation();
                setMenuOpen((v) => !v);
              }}
              aria-label="Toggle menu"
              aria-expanded={menuOpen}
            >
              <MenuIcon open={menuOpen} />
            </button>
          </div>
        </div>
        {menuOpen && (
          <div className="gf-header__mobile">
            <a href="/people" onClick={(e) => { e.preventDefault(); setMenuOpen(false); go("/people"); }}>For people</a>
            <a href="/business" onClick={(e) => { e.preventDefault(); setMenuOpen(false); go("/business"); }}>For businesses</a>
            <a href="/coverage" onClick={(e) => { e.preventDefault(); setMenuOpen(false); go("/coverage"); }}>Coverage</a>
            <a href="/help" onClick={(e) => { e.preventDefault(); setMenuOpen(false); go("/help"); }}>Help</a>
            <InstallAppButton />
          </div>
        )}
      </header>

      <section className="gf-trust-hero">
        <HeroGridTrail reducedMotion={false} />
        <div className="container gf-trust-hero__inner">
          <span className="gf-coverage-eyebrow">{eyebrow}</span>
          <h1>{title}</h1>
          <p>{intro}</p>
        </div>
      </section>

      <section className="gf-trust-body container">{children}</section>

      <SiteFooter
        go={go}
        dark={dark}
        description="Send crypto from anywhere. Recipients receive local money across Africa."
        showInstall
        columns={[
          {
            title: "Product",
            items: [
              { label: "For people", onClick: () => go("/people") },
              { label: "For businesses", onClick: () => go("/business") },
              { label: "Coverage", onClick: () => go("/coverage") },
              { label: "Track transfer", onClick: () => go("/status") },
            ],
          },
          {
            title: "Trust & Help",
            items: [
              { label: "How your money is protected", onClick: () => go("/protection") },
              { label: "Help & support", onClick: () => go("/help") },
            ],
          },
          {
            title: "Legal",
            items: [
              { label: "Terms of service", onClick: () => setLegal("terms") },
              { label: "Privacy policy", onClick: () => setLegal("privacy") },
            ],
          },
        ]}
        meta={["Staavlo Ltd.", "hello@staavlo.com"]}
      />
      {legal && <LegalModal type={legal} onClose={() => setLegal(null)} />}
    </main>
  );
}

type LookupResult = {
  reference: string;
  status: string;
  createdAt?: string;
  claimedAt?: string;
};

const STATUS_STEPS = ["Funded", "Link shared", "Claimed", "Paid out / Reclaimed"] as const;

export function StatusPage({ go, dark, setDark }: { go: (to: string) => void; dark: boolean; setDark: (v: boolean) => void }) {
  const [reference, setReference] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<LookupResult | null>(null);

  const lookup = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = reference.trim();
    if (!cleaned) return;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const res = await fetch(`/api/claims/${encodeURIComponent(cleaned)}`);
      const body = await res.json().catch(() => null);
      if (!res.ok || !body) {
        setError("Transfer reference not found. Check your link or reference code.");
        return;
      }
      setResult({
        reference: body.reference || cleaned,
        status: body.status || "available",
        createdAt: body.createdAt,
        claimedAt: body.claimedAt,
      });
    } catch {
      setError("Could not look up that reference right now.");
    } finally {
      setLoading(false);
    }
  };

  const activeStep =
    result?.status === "claimed"
      ? 3
      : result?.status === "expired"
        ? 3
        : result
          ? 2
          : 0;

  return (
    <TrustShell
      go={go}
      dark={dark}
      setDark={setDark}
      eyebrow="Transfer status"
      title="Track a transfer"
      intro="Enter your transfer reference or claim code to check where the money is."
    >
      <form className="gf-status-form" onSubmit={lookup}>
        <input
          type="text"
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          placeholder="Enter reference number or claim code…"
          aria-label="Reference number"
        />
        <Button kind="primary" disabled={loading || !reference.trim()}>
          {loading ? "Checking…" : "Check status"}
        </Button>
      </form>

      {error && <p className="gf-trust-alert" role="alert">{error}</p>}

      {result && (
        <div className="gf-status-card">
          <div className="gf-status-ref">
            <span>Reference number</span>
            <strong>{result.reference}</strong>
          </div>
          <ol className="gf-status-steps">
            {STATUS_STEPS.map((label, i) => {
              const done = i <= activeStep;
              const finalLabel =
                i === 3 && result.status === "expired"
                  ? "Reclaimed / Expired"
                  : i === 3 && result.status === "claimed"
                    ? "Paid out"
                    : label;
              return (
                <li key={label} className={done ? "is-done" : ""}>
                  <span>{done ? <MdCheck size={14} /> : i + 1}</span>
                  <strong>{finalLabel}</strong>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {!result && (
        <div className="gf-status-card">
          <div className="gf-status-ref">
            <span>How transfer stages work</span>
            <strong>Funded → Link shared → Claimed → Paid out (or Reclaimed)</strong>
          </div>
          <ol className="gf-status-steps">
            {STATUS_STEPS.map((label, i) => (
              <li key={label}>
                <span>{i + 1}</span>
                <strong>{label}</strong>
              </li>
            ))}
          </ol>
        </div>
      )}
    </TrustShell>
  );
}

export function ProtectionPage({ go, dark, setDark }: { go: (to: string) => void; dark: boolean; setDark: (v: boolean) => void }) {
  const explorerUrl = `https://explorer.solana.com/address/${ESCROW_PROGRAM_ID}?cluster=devnet`;
  return (
    <TrustShell
      go={go}
      dark={dark}
      setDark={setDark}
      eyebrow="Protection"
      title="How your money is protected"
      intro="Every transfer is held in an on-chain escrow program until it is claimed or reclaimed."
    >
      <div className="gf-trust-grid">
        <article className="gf-trust-card">
          <MdSecurity size={22} aria-hidden="true" />
          <h2>Held in escrow, not by us</h2>
          <p>
            You approve the outbound transfer first. Staavlo then locks a live quote, converts
            supported inputs to USDC under the hood, and holds that USDC in a per-transfer Solana
            escrow account controlled by a smart contract. Staavlo cannot move your funds to an
            unrelated address.
          </p>
        </article>
        <article className="gf-trust-card">
          <MdCheck size={22} aria-hidden="true" />
          <h2>Reclaim if unclaimed</h2>
          <p>
            Every transfer has an expiry window. If the recipient never claims it before the expiry
            date, you can reclaim the locked USDC back to your own wallet. The escrow never pushes
            funds anywhere on its own.
          </p>
        </article>
        <article className="gf-trust-card">
          <MdSecurity size={22} aria-hidden="true" />
          <h2>Optional 4-digit PIN</h2>
          <p>
            Add a PIN when creating a transfer and share it separately from the link so only the
            intended recipient can unlock the payout step.
          </p>
        </article>
      </div>

      <div className="gf-explorer-box">
        <div>
          <span>On-chain escrow program</span>
          <code>{ESCROW_PROGRAM_ID}</code>
        </div>
        <a href={explorerUrl} target="_blank" rel="noopener noreferrer" className="button secondary">
          View on Solana Explorer <MdOpenInNew size={15} />
        </a>
      </div>
    </TrustShell>
  );
}

export function HelpPage({ go, dark, setDark }: { go: (to: string) => void; dark: boolean; setDark: (v: boolean) => void }) {
  return (
    <TrustShell
      go={go}
      dark={dark}
      setDark={setDark}
      eyebrow="Help & Support"
      title="Need help with a transfer?"
      intro="Contact support, review our refund policy and stay safe from scams."
    >
      <div className="gf-trust-grid">
        <article className="gf-trust-card">
          <h2>Contact details</h2>
          <p>
            Operator: <strong>Staavlo Ltd.</strong>
          </p>
          <p>
            Email: <strong>hello@staavlo.com</strong>
          </p>
          <p>
            Address: <strong>14 Independence Ave, Accra</strong>
          </p>
          <p>
            Include your transfer reference number when reaching out so we can check payout status
            right away.
          </p>
        </article>

        <article className="gf-trust-card">
          <h2>Refund policy</h2>
          <p>
            Unclaimed transfers can be reclaimed in full from your dashboard once their expiry
            window passes. If a payout fails during delivery, the recipient can retry or update
            their payout details without losing funds.
          </p>
        </article>

        <article className="gf-trust-card gf-trust-card--warn">
          <MdWarning size={22} aria-hidden="true" />
          <h2>Scam warning</h2>
          <p>
            Staavlo will never ask for your wallet seed phrase, private key or remote device access.
            Only share a transfer link and PIN with someone you know and trust, and double-check the
            recipient’s payout details before confirming.
          </p>
        </article>
      </div>
    </TrustShell>
  );
}
