import { useEffect, useMemo, useRef, useState } from "react";
import { MdArrowForward, MdMenu, MdClose, MdSearch } from "react-icons/md";
import { useClient } from "@solana/react";
import { useConnectedWallet } from "@solana/kit-plugin-wallet/react";
import { Button, StaavloLogo, ThemeButton } from "../components/AppShared";
import { InstallAppButton } from "../components/InstallAppButton";
import { COVERAGE_DATA, getCoverageData, type CoverageCountry } from "../lib/coverage";
import { readSenderDisplayName } from "../lib/senderProfile";
import { type SolanaClient } from "../lib/solana/client";
import LegalModal from "../legal/LegalModal";
import { CoverageMap } from "./CoverageMap";
import { HeroGridTrail } from "./HeroGridTrail";
import { SiteFooter } from "./SiteFooter";
import "./landing.css";

function statusLabel(status: CoverageCountry["status"]) {
  return status === "Live" ? "Live now" : "Coming soon";
}

export default function CoveragePage({
  go,
  dark,
  setDark,
}: {
  go: (to: string) => void;
  dark: boolean;
  setDark: (v: boolean) => void;
}) {
  const [data, setData] = useState(COVERAGE_DATA);
  const [query, setQuery] = useState("");
  const [selectedCountry, setSelectedCountry] = useState<CoverageCountry | null>(null);
  const [legal, setLegal] = useState<"terms" | "privacy" | "fees" | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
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
    void getCoverageData().then(setData);
  }, []);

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

  const filteredCountries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return data.countries;
    return data.countries.filter((c) =>
      `${c.name} ${c.currency} ${c.provider} ${c.status}`.toLowerCase().includes(q),
    );
  }, [data.countries, query]);

  const liveCount = data.countries.filter((c) => c.status === "Live").length;
  const availableCurrencies = data.currencies.filter((c) => c.status === "Available");

  return (
    <main className={`site gf-coverage-page ${dark ? "dark" : ""}`}>
      <header
        ref={headerRef}
        className={`gf-header ${scrolled ? "gf-header--scrolled" : ""} ${menuOpen ? "gf-header--open" : ""}`}
      >
        <div className="gf-header__inner container">
          <StaavloLogo onClick={() => go("/")} dark={dark} />
          <nav
            className={`gf-header__pill ${menuOpen ? "gf-header__pill--open" : ""}`}
            aria-label="Primary"
          >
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
              {menuOpen ? <MdClose /> : <MdMenu />}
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

      <section className="gf-coverage-hero">
        <HeroGridTrail reducedMotion={false} />
        <div className="container gf-coverage-hero__inner">
          <span className="gf-coverage-eyebrow">Coverage</span>
          <h1 className="gf-coverage-title">Send from anywhere. Received across Africa.</h1>
          <p className="gf-coverage-intro">
            See where we pay out, what you can pay with and who delivers the money.
          </p>
          <div className="gf-coverage-stats" aria-label="Coverage summary">
            <div className="gf-coverage-stat">
              <strong>{data.countries.length}</strong>
              <span>payout corridors listed</span>
            </div>
            <div className="gf-coverage-stat">
              <strong>{liveCount}</strong>
              <span>{liveCount === 1 ? "corridor live now" : "corridors live now"}</span>
            </div>
            <div className="gf-coverage-stat">
              <strong>{availableCurrencies.length}</strong>
              <span>{availableCurrencies.length === 1 ? "currency available now" : "currencies available now"}</span>
            </div>
          </div>
          <CoverageMap
            countries={data.countries}
            selectedId={selectedCountry?.id ?? null}
            onSelect={setSelectedCountry}
          />
        </div>
      </section>

      <section className="gf-coverage-section container">
        <div className="gf-coverage-head">
          <div>
            <h2>Payout corridors</h2>
            <p>Search countries, local currencies, payout methods and delivery providers.</p>
          </div>
          <label className="gf-coverage-search">
            <MdSearch size={18} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search country or provider…"
              aria-label="Search payout corridors"
            />
          </label>
        </div>

        <div className="gf-coverage-table-wrap">
          <table className="gf-coverage-table">
            <thead>
              <tr>
                <th>Country</th>
                <th>Status</th>
                <th>Local currency</th>
                <th>Payout methods</th>
                <th>Payout provider</th>
              </tr>
            </thead>
            <tbody>
              {filteredCountries.map((country) => (
                <tr
                  key={country.id}
                  className={selectedCountry?.id === country.id ? "is-selected" : ""}
                  onClick={() => setSelectedCountry(country)}
                >
                  <td><strong>{country.name}</strong></td>
                  <td>
                    <span className={`gf-coverage-badge ${country.status === "Live" ? "is-live" : "is-soon"}`}>
                      {statusLabel(country.status)}
                    </span>
                  </td>
                  <td>
                    {country.currency || <span className="gf-coverage-tbd">Not open yet</span>}
                  </td>
                  <td>
                    {country.payoutMethods.length ? (
                      country.payoutMethods.join(", ")
                    ) : (
                      <span className="gf-coverage-tbd">Not open yet</span>
                    )}
                  </td>
                  <td>{country.provider || <span className="gf-coverage-tbd">Not set yet</span>}</td>
                </tr>
              ))}
              {filteredCountries.length === 0 && (
                <tr>
                  <td colSpan={5} className="gf-coverage-empty">
                    No countries match “{query.trim()}”. Try another country or provider.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="gf-coverage-section container">
        <div className="gf-coverage-two-col">
          <div>
            <h2>Pay with</h2>
            <p>Cryptocurrencies accepted from your wallet when funding a transfer.</p>
            <div className="gf-paywith-grid">
              {data.currencies.map((asset) => (
                <article key={asset.symbol} className="gf-paywith-card">
                  <div>
                    <strong>{asset.symbol}</strong>
                    <span>{asset.name} · {asset.network}</span>
                  </div>
                  <span className={`gf-coverage-badge ${asset.status === "Available" ? "is-live" : "is-soon"}`}>
                    {asset.status === "Available" ? "Available now" : "Coming soon"}
                  </span>
                </article>
              ))}
            </div>
          </div>

          <div>
            <h2>Updates</h2>
            <p>Dated rollout updates for new payout countries and supported currencies.</p>
            <ol className="gf-updates-list">
              {data.updates.map((item) => (
                <li key={`${item.date}-${item.title}`}>
                  <time dateTime={item.date}>{item.date}</time>
                  <strong>{item.title}</strong>
                  <p>{item.detail}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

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
