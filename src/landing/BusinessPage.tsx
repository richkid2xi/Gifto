import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useClient } from "@solana/react";
import { useConnectedWallet } from "@solana/kit-plugin-wallet/react";
import {
  MdAccountBalanceWallet,
  MdArrowForward,
  MdCheck,
  MdClose,
  MdKeyboardArrowDown,
  MdLock,
  MdMenu,
  MdPayments,
  MdSend,
  MdVerified,
} from "react-icons/md";
import { InstallAppButton } from "../components/InstallAppButton";
import { useHeroGridLight } from "./useHeroGridLight";
import { HeroGridTrail } from "./HeroGridTrail";
import { HeroFeatureVisual } from "./HeroFeatureVisual";
import { useHeroFloat } from "./useHeroFloat";
import { useCardLight } from "./useCardLight";
import { BusinessVerificationVisual, PayrollFeaturePreview, type PayrollFeatureId } from "./PayrollPreviews";
import { WaitlistSection, scrollToWaitlist } from "./WaitlistSection";
import { readSenderDisplayName } from "../lib/senderProfile";
import { type SolanaClient } from "../lib/solana/client";
import { Button, StaavloLogo, ThemeButton } from "../components/AppShared";
import { SectionHeading } from "../components/ui/SectionHeading";
import { SiteFooter } from "./SiteFooter";
import "./landing.css";
import { StretchHeadline } from "./LandingPage";
import LegalModal from "../legal/LegalModal";

export default function BusinessPage({
  go,
  dark,
  setDark,
}: {
  go: (to: string) => void;
  dark: boolean;
  setDark: (v: boolean) => void;
}) {
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [legal, setLegal] = useState<"terms" | "privacy" | "fees" | null>(null);
  const [scrolled, setScrolled] = useState(() => window.scrollY > 10);
  const [team, setTeam] = useState([
    { name: "Ama Mensah", role: "Operations", amount: "GH₵ 4,200", status: "Confirmed" },
    { name: "Kwame Osei", role: "Engineering", amount: "GH₵ 6,800", status: "Confirmed" },
    { name: "Esi Boateng", role: "Design", amount: "GH₵ 5,100", status: "Pending" },
    { name: "Kofi Asare", role: "Sales", amount: "GH₵ 3,900", status: "Confirmed" },
    { name: "Abena Owusu", role: "Finance", amount: "GH₵ 7,250", status: "Paid" },
  ]);
  const [total, setTotal] = useState(27250);
  const [chartValues, setChartValues] = useState([42, 58, 35, 71, 48, 63, 52]);
  const [activity, setActivity] = useState([
    { time: "2m ago", text: "Ama Mensah confirmed details" },
    { time: "14m ago", text: "Payroll draft created" },
    { time: "1h ago", text: "Kofi Asare added to team" },
    { time: "3h ago", text: "Business account verified" },
  ]);
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const siteRef = useRef<HTMLElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const [activePayrollFeature, setActivePayrollFeature] = useState(0);
  useHeroGridLight(siteRef, reducedMotion);
  useHeroFloat(siteRef, reducedMotion);
  useCardLight(siteRef, reducedMotion);


  const client = useClient<SolanaClient>();
  const connectedWallet = useConnectedWallet(client);
  const walletAddress = connectedWallet?.account.address;
  const authenticated = Boolean(walletAddress);
  const sendTarget = authenticated ? "/app" : "/connect";
  const accountName = walletAddress
    ? readSenderDisplayName(walletAddress) || connectedWallet?.wallet.name || ""
    : "";
  const avatarInitial = accountName.trim().charAt(0).toUpperCase() || "B";

  useEffect(() => {
    return () => {
      document.body.classList.remove("gf-mobile-menu-open");
      document.body.style.overflow = "";
    };
  }, []);
  useEffect(() => {
    const closeOnDesktop = () => {
      if (window.innerWidth >= 1024) setOpen(false);
    };
    closeOnDesktop();
    window.addEventListener("resize", closeOnDesktop, { passive: true });
    return () => window.removeEventListener("resize", closeOnDesktop);
  }, []);
  useEffect(() => {
    document.body.classList.toggle("gf-mobile-menu-open", open);
    document.body.style.overflow = open ? "hidden" : "";
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onClick = (event: MouseEvent) => {
      if (!headerRef.current) return;
      if (!headerRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, [open]);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, []);

  useLayoutEffect(() => {
    const root = siteRef.current;
    if (!root) return;
    const targets = Array.from(root.querySelectorAll<HTMLElement>("[data-gf-reveal]"));
    if (reducedMotion || typeof IntersectionObserver === "undefined") {
      root.classList.remove("gf-anim-ready");
      for (const target of targets) target.classList.add("is-inview");
      return;
    }
    root.classList.add("gf-anim-ready");
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-inview");
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.16, rootMargin: "0px 0px -6% 0px" },
    );
    for (const target of targets) {
      if (!target.classList.contains("is-inview")) observer.observe(target);
    }
    return () => observer.disconnect();
  }, [reducedMotion]);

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

  useEffect(() => {
    const root = siteRef.current;
    if (!root) return;
    const removeParallax = () => root.style.removeProperty("--gf-business-parallax");
    if (reducedMotion) {
      removeParallax();
      return;
    }
    const desktop = window.matchMedia("(min-width: 1024px)");
    let frame = 0;
    const update = () => {
      if (!desktop.matches) {
        removeParallax();
        return;
      }
      const offset = Math.min(14, Math.max(0, window.scrollY * 0.05));
      root.style.setProperty("--gf-business-parallax", `${offset.toFixed(2)}px`);
    };
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    desktop.addEventListener?.("change", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      desktop.removeEventListener?.("change", onScroll);
      cancelAnimationFrame(frame);
      removeParallax();
    };
  }, [reducedMotion]);

  useEffect(() => {
    const names = ["Ama Mensah", "Kwame Osei", "Esi Boateng", "Kofi Asare", "Abena Owusu"];
    const events = ["confirmed details", "updated payout details", "joined the team", "approved a payout"];
    const id = window.setInterval(() => {
      setTeam((prev) => {
        const next = prev.map((member) => ({ ...member }));
        const pendingIndex = next.findIndex((member) => member.status === "Pending");
        if (pendingIndex >= 0 && Math.random() < 0.45) {
          next[pendingIndex].status = "Confirmed";
        }
        return next;
      });
      setTotal((prev) => prev + Math.round((Math.random() - 0.5) * 240));
      setChartValues((prev) =>
        prev.map((value) => Math.max(20, Math.min(92, value + Math.round((Math.random() - 0.5) * 8)))),
      );
      setActivity((prev) => {
        const who = names[Math.floor(Math.random() * names.length)];
        const event = events[Math.floor(Math.random() * events.length)];
        return [{ time: "just now", text: `${who} ${event}` }, ...prev].slice(0, 5);
      });
    }, 4600);
    return () => window.clearInterval(id);
  }, []);

  const steps = [
    {
      icon: <MdVerified size={18} />,
      title: "Verify your business",
      text: "Create a verified business account.",
    },
    {
      icon: <MdAccountBalanceWallet size={18} />,
      title: "Add your team",
      text: "Add your staff and how they get paid.",
    },
    {
      icon: <MdCheck size={18} />,
      title: "Staff confirm their details",
      text: "Staff confirm their details before payday.",
    },
    {
      icon: <MdPayments size={18} />,
      title: "Approve and pay everyone",
      text: "Approve once and pay the whole team.",
    },
  ];

  const faqs = [
    [
      "Is payroll available now?",
      "Payroll is coming soon. Join the waitlist to be notified when it launches.",
    ],
    [
      "Does the business need a wallet?",
      "Yes. The business connects a crypto wallet to fund payroll.",
    ],
    [
      "How do staff receive their pay?",
      "Staff receive local money. More payout options are coming.",
    ],
    [
      "Which countries can I pay staff in?",
      "The supported countries are shown when you add a team member.",
    ],
  ];

  return (
    <main ref={siteRef} className={`site ${dark ? "dark" : ""}`}>
      <header ref={headerRef} className={`gf-header ${scrolled ? "gf-header--scrolled" : ""} ${open ? "gf-header--open" : ""}`}>
        <div className="gf-header__inner container">
          <StaavloLogo onClick={() => go("/")} dark={dark} />
          <nav className={`gf-header__pill ${open ? "gf-header__pill--open" : ""}`} aria-label="Primary">
            <a href="#how" onClick={() => setOpen(false)}>
              How it works
            </a>
            <a href="#who" onClick={() => setOpen(false)}>
              Who it's for
            </a>
            <a href="#safety" onClick={() => setOpen(false)}>
              Safety
            </a>
            <a
              href="/coverage"
              onClick={(event) => {
                event.preventDefault();
                setOpen(false);
                go("/coverage");
              }}
            >
              Coverage
            </a>
            <a
              href="/help"
              onClick={(event) => {
                event.preventDefault();
                setOpen(false);
                go("/help");
              }}
            >
              Help
            </a>
          </nav>
          <div className="gf-header__actions">
            <ThemeButton dark={dark} setDark={setDark} />
            {authenticated ? (
              <a
                href="/app"
                className="gf-avatar-link gf-header__account"
                aria-label={accountName ? `Open your dashboard, ${accountName}` : "Open your dashboard"}
                onClick={(event) => {
                  event.preventDefault();
                  go("/app");
                }}
              >
                <span className="gf-avatar-link__circle" aria-hidden="true">
                  {avatarInitial}
                </span>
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
                setOpen((value) => !value);
              }}
              aria-label="Toggle menu"
              aria-expanded={open}
            >
              {open ? <MdClose /> : <MdMenu />}
            </button>
          </div>
        </div>
        {open && (
          <div className="gf-header__mobile">
            <a href="#how" onClick={() => setOpen(false)}>
              How it works
            </a>
            <a href="#who" onClick={() => setOpen(false)}>
              Who it's for
            </a>
            <a href="#safety" onClick={() => setOpen(false)}>
              Safety
            </a>
            <a
              href="/coverage"
              onClick={(event) => {
                event.preventDefault();
                setOpen(false);
                go("/coverage");
              }}
            >
              Coverage
            </a>
            <a
              href="/help"
              onClick={(event) => {
                event.preventDefault();
                setOpen(false);
                go("/help");
              }}
            >
              Help
            </a>
            <InstallAppButton />
            {authenticated ? (
              <a
                href="/app"
                onClick={(event) => {
                  event.preventDefault();
                  setOpen(false);
                  go("/app");
                }}
              >
                Open dashboard
              </a>
            ) : (
              <Button onClick={() => go("/connect")}>
                Launch app <MdArrowForward size={16} />
              </Button>
            )}
          </div>
        )}
      </header>

      <section className="gf-hero">
        <HeroGridTrail reducedMotion={reducedMotion} />
        <div className="gf-hero__inner container gf-hero__inner--split">
          <div className="gf-hero__copy">
            <span className="gf-hero__eyebrow">
              <span className="gf-hero__eyebrow-dot" aria-hidden="true" />
              Payroll coming soon
            </span>
            <StretchHeadline
              className="gf-hero__title gf-hero__title--stretch"
              text="Pay your team in one run."
            />
            <h2 className="gf-hero__subtitle">Payroll is coming soon.</h2>
            <p className="gf-hero__text">
              Pay your team across Africa from anywhere. Fund payroll from your crypto wallet and
              your staff receive local money.
            </p>
            <div className="gf-hero__buttons">
              <Button kind="mint" onClick={scrollToWaitlist}>
                Join the waitlist <MdArrowForward size={16} />
              </Button>
              <Button kind="secondary" onClick={() => go("/people")}>
                For people
              </Button>
            </div>
          </div>
          <div className="gf-hero__visual">
            <div className="gf-hero__glow" aria-hidden="true" />
            <HeroFeatureVisual
              className="gf-feature--business"
              src="/staavlo-business-hero.webp"
              srcSet="/staavlo-business-hero-760.webp 760w, /staavlo-business-hero.webp 1280w"
              sizes="(max-width: 767px) 92vw, 620px"
              alt="A team checking a payout run together on a laptop and phones"
              width={1280}
              height={851}
              badge="One Wallet Run"
              sub="Staff receive local money"
            />
          </div>
        </div>
      </section>

      <section id="how" className="gf-steps container">
        <SectionHeading title="Four steps, no fuss" text="From verification to payday." reveal />
        <ol className="gf-business-steps" data-gf-reveal="stair">
          {steps.map((step, index) => (
            <li
              key={step.title}
              className="gf-business-step"
              style={{ "--gf-business-step-index": index } as CSSProperties}
            >
              <span className="gf-business-step__number" aria-hidden="true">
                {index + 1}
              </span>
              <div className="gf-business-step__body">
                <div className="gf-business-step__title-row">
                  <span className="gf-business-step__icon" aria-hidden="true">
                    {step.icon}
                  </span>
                  <h3 className="gf-business-step__title">{step.title}</h3>
                </div>
                <p className="gf-business-step__text">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section id="who" className="gf-who container">
        <div className="gf-who__layout">
          <div className="gf-who__intro" data-gf-reveal="fade">
            <SectionHeading
              title="Who payroll is for"
              text="For any business paying a team, near or far."
              reveal
            />
            <p className="gf-who__lede">
              Fund from your crypto wallet. Your team gets local money.
            </p>
          </div>
          <ol className="gf-who__list" data-gf-reveal="stair">
            {[
              { title: "Small businesses", text: "Pay a small team without a complex payroll system." },
              { title: "Startups", text: "Pay your early team as you grow." },
              { title: "Remote teams", text: "Pay people wherever they work, in one run." },
              { title: "Teams paying contractors", text: "Pay contractors alongside employees." },
            ].map((item, index) => (
              <li
                key={item.title}
                className="gf-who__row"
                style={{ "--gf-who-index": index } as CSSProperties}
                tabIndex={0}
              >
                <span className="gf-who__number" aria-hidden="true">
                  {index + 1}
                </span>
                <div className="gf-who__row-body">
                  <h3 className="gf-who__row-title">{item.title}</h3>
                  <p className="gf-who__row-text">{item.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="preview" className="gf-payroll container">
        <SectionHeading
          title="Payroll features"
          text="What's coming with payroll."
          reveal
        />
        <div className="gf-payroll__tabs" role="tablist" aria-label="Payroll features">
          {[
            { id: "team", title: "Team management", text: "Add workers and their payout details." },
            { id: "confirm", title: "Staff confirmation", text: "Workers confirm their details before payday." },
            { id: "run", title: "Payroll run", text: "Approve and pay everyone in one run." },
            { id: "status", title: "Payout status", text: "Track each payout and retry if needed." },
          ].map((feature, index) => (
            <button
              key={feature.id}
              type="button"
              role="tab"
              aria-selected={activePayrollFeature === index}
              aria-controls={`payroll-panel-${feature.id}`}
              id={`payroll-tab-${feature.id}`}
              className={`gf-payroll__tab${activePayrollFeature === index ? " is-active" : ""}`}
              onClick={() => setActivePayrollFeature(index)}
            >
              {feature.title}
            </button>
          ))}
        </div>
        {[
          { id: "team", title: "Team management", text: "Add workers and their payout details." },
          { id: "confirm", title: "Staff confirmation", text: "Workers confirm their details before payday." },
          { id: "run", title: "Payroll run", text: "Approve and pay everyone in one run." },
          { id: "status", title: "Payout status", text: "Track each payout and retry if needed." },
        ].map((feature, index) => (
          <div
            key={feature.id}
            id={`payroll-panel-${feature.id}`}
            role="tabpanel"
            aria-labelledby={`payroll-tab-${feature.id}`}
            hidden={activePayrollFeature !== index}
            className="gf-payroll__panel"
          >
            <div className="gf-payroll__panel-grid">
              <div className="gf-payroll__panel-copy">
                <h3 className="gf-payroll__panel-title">{feature.title}</h3>
                <p className="gf-payroll__panel-text">{feature.text}</p>
              </div>
              {activePayrollFeature === index && (
                <PayrollFeaturePreview featureId={feature.id as PayrollFeatureId} />
              )}
            </div>
          </div>
        ))}
      </section>

      <section id="safety" className="gf-looked-after container">
        <SectionHeading title="Your payroll, looked after" text="What happens before and during payday." reveal />
        <div className="gf-looked-after__grid" data-gf-reveal="bg">
          <article className="gf-looked-after__card gf-looked-after__card--large" data-gf-reveal="fade">
            <span className="gf-looked-after__icon" aria-hidden="true">
              <MdVerified size={24} />
            </span>
            <h3 className="gf-looked-after__title">Verified business accounts</h3>
            <p className="gf-looked-after__text">
              Business accounts are verified before payroll runs.
            </p>
            <BusinessVerificationVisual />
          </article>
          <article className="gf-looked-after__card" data-gf-reveal="fade" style={{ "--gf-reveal-delay": "60ms" } as CSSProperties}>
            <span className="gf-looked-after__icon" aria-hidden="true">
              <MdCheck size={20} />
            </span>
            <h3 className="gf-looked-after__title">Staff confirm details before payday</h3>
            <p className="gf-looked-after__text">
              Everyone checks their payout details before money moves.
            </p>
          </article>
          <article className="gf-looked-after__card" data-gf-reveal="fade" style={{ "--gf-reveal-delay": "120ms" } as CSSProperties}>
            <span className="gf-looked-after__icon" aria-hidden="true">
              <MdLock size={20} />
            </span>
            <h3 className="gf-looked-after__title">You approve before anyone is paid</h3>
            <p className="gf-looked-after__text">
              Nothing leaves your wallet until you approve it.
            </p>
          </article>
        </div>
      </section>

      <section id="faq" className="gf-faq">
        <div className="gf-faq__inner">
          <div className="gf-faq__heading" data-gf-reveal="fade">
            <h2 className="gf-faq__title">Questions businesses ask</h2>
          </div>
          <div className="gf-faq__list" data-gf-reveal="fade">
            {faqs.map(([q, a], index) => {
              const isOpen = openFaq === index;
              return (
                <div key={q} className={`gf-faq__item${isOpen ? " is-open" : ""}`}>
                  <button
                    type="button"
                    className="gf-faq__summary"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : index)}
                  >
                    <span className="gf-faq__question">{q}</span>
                    <MdKeyboardArrowDown className="gf-faq__chevron" size={18} />
                  </button>
                  {isOpen && (
                    <div className="gf-faq__answer">
                      <p>{a}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section id="waitlist-cta" className="gf-cta">
        <div className="gf-cta__inner gf-cta__inner--dark" data-gf-reveal="bg">
          <WaitlistSection />
        </div>
      </section>

      <SiteFooter
        go={go}
        dark={dark}
        description="Pay your whole team in one run. Fund with crypto, they receive local money."
        showInstall
        columns={[
          {
            title: "Product",
            items: [
              { label: "Home", onClick: () => go("/") },
              { label: "For people", onClick: () => go("/people") },
              { label: "Coverage", onClick: () => go("/coverage") },
              { label: "Track transfer", onClick: () => go("/status") },
              { label: "How your money is protected", onClick: () => go("/protection") },
              { label: "Help", onClick: () => go("/help") },
              {
                label: "Join the waitlist",
                onClick: scrollToWaitlist,
              },
            ],
          },
          {
            title: "Supported",
            items: [
              { label: "Available at launch: SOL and USDC on Solana." },
              { label: "Coming later: Bitcoin and Ethereum." },
              { label: "More countries coming soon" },
            ],
          },
          {
            title: "Safety & Fees",
            items: [
              { label: "Fee disclosure", onClick: () => setLegal("fees") },
              { label: "Verified business accounts" },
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
