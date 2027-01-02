import { Fragment, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useClient } from "@solana/react";
import { useConnectedWallet } from "@solana/kit-plugin-wallet/react";
import {
  MdAccountBalanceWallet,
  MdArrowForward,
  MdChat,
  MdChatBubble,
  MdCheck,
  MdClose,
  MdEmergency,
  MdFavorite,
  MdGroup,
  MdHome,
  MdSchool,
  MdStorefront,
  MdKeyboardArrowDown,
  MdLock,
  MdMenu,
  MdMessage,
  MdPayments,
  MdReplay,
  MdSchedule,
  MdSend,
  MdVerified,
} from "react-icons/md";
import { InstallAppButton } from "../components/InstallAppButton";
import { useHeroGridLight } from "./useHeroGridLight";
import { HeroGridTrail } from "./HeroGridTrail";
import { HeroFeatureVisual } from "./HeroFeatureVisual";
import { useHeroFloat } from "./useHeroFloat";
import { useCardLight } from "./useCardLight";
import { readSenderDisplayName } from "../lib/senderProfile";
import { type SolanaClient } from "../lib/solana/client";
import { Button, Modal, StaavloLogo, ThemeButton } from "../components/AppShared";
import { SectionHeading } from "../components/ui/SectionHeading";
import { SiteFooter } from "./SiteFooter";
import LegalModal from "../legal/LegalModal";
import "./landing.css";

function StretchHeadline({ text, className }: { text: string; className?: string }) {
  let letterIndex = 0;
  const words = text.split(" ");
  return (
    <h1 className={className} aria-label={text}>
      <span className="gf-hero__headline" aria-hidden="true">
        {words.map((word, wordIndex) => (
          <Fragment key={`${word}-${wordIndex}`}>
            <span className="gf-hero__word">
              {Array.from(word).map((letter, index) => {
                const currentIndex = letterIndex;
                letterIndex += 1;
                return (
                  <span
                    key={index}
                    className="gf-hero__letter"
                    style={{ "--gf-letter-index": currentIndex } as CSSProperties}
                  >
                    {letter}
                  </span>
                );
              })}
            </span>
            {wordIndex < words.length - 1 ? " " : null}
          </Fragment>
        ))}
      </span>
    </h1>
  );
}

export default function PeoplePage({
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
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const siteRef = useRef<HTMLElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const stepperRef = useRef<HTMLDivElement>(null);
  const beforeRef = useRef<HTMLElement>(null);
  const [stepProgress, setStepProgress] = useState(0);
  const [beforeCount, setBeforeCount] = useState(reducedMotion ? 3 : 0);
  useHeroGridLight(siteRef, reducedMotion);
  useHeroFloat(siteRef, reducedMotion);
  useCardLight(siteRef, reducedMotion);
  const currentPath = window.location.pathname || "/";

  const client = useClient<SolanaClient>();
  const connectedWallet = useConnectedWallet(client);
  const walletAddress = connectedWallet?.account.address;
  const authenticated = Boolean(walletAddress);
  const sendTarget = authenticated ? "/app" : "/connect";
  const accountName = walletAddress
    ? readSenderDisplayName(walletAddress) || connectedWallet?.wallet.name || ""
    : "";
  const avatarInitial = accountName.trim().charAt(0).toUpperCase() || "S";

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
    const removeParallax = () => root.style.removeProperty("--gf-people-parallax");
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
      const offset = Math.min(18, Math.max(0, window.scrollY * 0.06));
      root.style.setProperty("--gf-people-parallax", `${offset.toFixed(2)}px`);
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
    if (reducedMotion) {
      setStepProgress(1);
      return;
    }
    let frame = 0;
    const update = () => {
      const element = stepperRef.current;
      if (!element) return;
      const rect = element.getBoundingClientRect();
      const viewport = window.innerHeight || document.documentElement.clientHeight || 1;
      const startY = viewport * 0.85;
      const endY = viewport * 0.45;
      const total = startY - endY + rect.height;
      const next = total > 0 ? (startY - rect.top) / total : 0;
      setStepProgress(Math.min(1, Math.max(0, next)));
    };
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [reducedMotion]);

  useEffect(() => {
    if (reducedMotion) {
      setBeforeCount(3);
      return;
    }
    const element = beforeRef.current;
    if (!element) return;
    const timers: number[] = [];
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        timers.push(window.setTimeout(() => setBeforeCount(1), 180));
        timers.push(window.setTimeout(() => setBeforeCount(2), 480));
        timers.push(window.setTimeout(() => setBeforeCount(3), 780));
      },
      { threshold: 0.35 },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [reducedMotion]);

  const effectiveStepProgress = reducedMotion ? 1 : stepProgress;
  const stepThresholds = [0.04, 0.2, 0.36, 0.5] as const;
  const lineProgress = Math.min(
    1,
    Math.max(
      0,
      (effectiveStepProgress - stepThresholds[0]) /
        (stepThresholds[stepThresholds.length - 1] - stepThresholds[0]),
    ),
  );

  const steps = [
    {
      icon: <MdAccountBalanceWallet size={18} />,
      title: "Connect your wallet",
      text: "Use your crypto wallet.",
    },
    {
      icon: <MdPayments size={18} />,
      title: "Enter an amount",
      text: "Pick your token and how much to send.",
    },
    {
      icon: <MdSend size={18} />,
      title: "Share the link",
      text: "Send the private link to your recipient.",
    },
    {
      icon: <MdCheck size={18} />,
      title: "They receive it",
      text: "It arrives as local money. More payout options are coming.",
    },
  ];

  const ways = [
    {
      icon: <MdFavorite size={24} />,
      title: "Family support",
      text: "Send money for food, transport and daily needs.",
    },
    {
      icon: <MdHome size={24} />,
      title: "Rent",
      text: "Help with rent and housing costs.",
    },
    {
      icon: <MdSchool size={24} />,
      title: "School fees",
      text: "Pay school costs for family or friends.",
    },
    {
      icon: <MdStorefront size={24} />,
      title: "Freelance work",
      text: "Pay freelancers and service providers.",
    },
  ];

  const faqs = [
    [
      "Does the person receiving need a wallet?",
      "No. They only need their payout details. More places are being added.",
    ],
    [
      "What happens if they do not claim it?",
      "The transfer is held in escrow. When it expires unclaimed, you can reclaim the full locked amount.",
    ],
    [
      "What does Staavlo charge?",
      "A service fee is shown before you sign. You approve the full cost.",
    ],
    [
      "What if a payout fails?",
      "The recipient can try again, update their payout details or contact support.",
    ],
    [
      "Can I send to a bank account?",
      "Bank payouts are coming soon.",
    ],
  ];

  return (
    <main ref={siteRef} className={`site gf-people ${dark ? "dark" : ""}`}>
      <header ref={headerRef} className={`gf-header ${scrolled ? "gf-header--scrolled" : ""} ${open ? "gf-header--open" : ""}`}>
        <div className="gf-header__inner container">
          <StaavloLogo onClick={() => go("/")} dark={dark} />
          <nav className={`gf-header__pill ${open ? "gf-header__pill--open" : ""}`} aria-label="Primary">
            <a href="#how" onClick={() => setOpen(false)}>
              How it works
            </a>
            <a href="#safety" onClick={() => setOpen(false)}>
              Safety
            </a>
            <a href="#faq" onClick={() => setOpen(false)}>
              FAQ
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
            <a href="#safety" onClick={() => setOpen(false)}>
              Safety
            </a>
            <a href="#faq" onClick={() => setOpen(false)}>
              FAQ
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
            <StretchHeadline
              className="gf-hero__title gf-hero__title--stretch"
              text="Send crypto with a link."
            />
            <h2 className="gf-hero__subtitle">
              <span className="gf-hero__accent">No sign-up to send</span>
            </h2>
            <p className="gf-hero__text">
              Pay from your crypto wallet anywhere, share a private link, and they receive local
              money across Africa.
            </p>
            <div className="gf-hero__buttons">
              <Button kind="mint" onClick={() => go(sendTarget)}>
                Send money <MdArrowForward size={16} />
              </Button>
              <Button kind="secondary" onClick={() => go("/business")}>
                For business
              </Button>
            </div>
          </div>
          <div className="gf-hero__visual">
            <div className="gf-hero__glow" aria-hidden="true" />
            <HeroFeatureVisual
              className="gf-feature--people"
              src="/staavlo-people-hero.webp"
              srcSet="/staavlo-people-hero-520.webp 520w, /staavlo-people-hero.webp 1000w"
              sizes="(max-width: 767px) 88vw, 460px"
              alt="A smiling woman using her phone to receive local money"
              width={1000}
              height={975}
              badge="Local Payout Ready"
              sub="Direct to wallet or bank"
            />
          </div>
        </div>
      </section>

      <section id="how" className="gf-steps container">
        <SectionHeading title="Four steps, no fuss" text="From your wallet to their hands." reveal />
        <div
          ref={stepperRef}
          className="gf-steps__stepper"
          style={{ "--gf-steps-progress": lineProgress } as CSSProperties}
        >
          <div className="gf-steps__progress" aria-hidden="true">
            <span className="gf-steps__progress-fill" />
          </div>
          <div className="gf-steps__grid">
            {steps.map((step, index) => {
              const isRevealed = effectiveStepProgress >= stepThresholds[index];
              const nextThreshold = stepThresholds[index + 1];
              const connectorFill =
                nextThreshold !== undefined
                  ? Math.min(
                      1,
                      Math.max(
                        0,
                        (effectiveStepProgress - stepThresholds[index]) /
                          (nextThreshold - stepThresholds[index]),
                      ),
                    )
                  : 0;
              return (
                <div
                  className={`gf-step${isRevealed ? " is-revealed" : ""}`}
                  key={step.title}
                  style={{ "--gf-step-index": index } as CSSProperties}
                >
                  <div className="gf-step__rail" aria-hidden="true">
                    <span className={`gf-step__marker${isRevealed ? " is-active" : ""}`}>
                      {index + 1}
                    </span>
                    {index < steps.length - 1 && (
                      <span className="gf-step__connector">
                        <span
                          className="gf-step__connector-fill"
                          style={{ transform: `scaleY(${connectorFill})` }}
                        />
                      </span>
                    )}
                  </div>
                  <article className="gf-steps__card">
                    <span className="gf-steps__icon" aria-hidden="true">
                      {step.icon}
                    </span>
                    <h3 className="gf-steps__title">{step.title}</h3>
                    <p className="gf-steps__text">{step.text}</p>
                  </article>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section id="ways" className="gf-care container">
        <SectionHeading
          title="Ways to use it"
          text="A few simple ways to send money with a private link."
          reveal
        />
        <div className="gf-ways-stair" data-gf-reveal="stair">
          {ways.map((way, index) => (
            <article
              key={way.title}
              className="gf-way-tile"
              tabIndex={0}
              style={{ "--gf-way-index": index } as CSSProperties}
            >
              <span className="gf-way-tile__icon" aria-hidden="true">
                {way.icon}
              </span>
              <div className="gf-way-tile__caption">
                <h3>{way.title}</h3>
                <p>{way.text}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section id="before" ref={beforeRef} className="gf-before container" aria-labelledby="before-title">
        <div className="gf-before__panel" data-gf-reveal="fade">
          <div className="gf-before__intro">
            <span className="gf-before__eyebrow">Checklist</span>
            <h2 id="before-title" className="gf-before__title">
              Before you send
            </h2>
            <p className="gf-before__text">
              Have these three things ready, and you can set up a transfer in a few steps.
            </p>
          </div>
          <div className="gf-before__checklist">
            <div className="gf-before__progress" aria-hidden="true">
              <span
                className="gf-before__progress-fill"
                style={{ width: `${(beforeCount / 3) * 100}%` }}
              />
            </div>
            <ul className="gf-before__list">
              {[
                {
                  title: "Your crypto wallet",
                  text: "Connect a wallet with funds for the transfer.",
                },
                {
                  title: "The recipient's payout details",
                  text: "Have the details for how they'll be paid.",
                },
                {
                  title: "The private link",
                  text: "Share it with the person you are sending to.",
                },
              ].map((item, index) => (
                <li key={item.title} className={beforeCount > index ? "is-done" : ""}>
                  <span className="gf-before__check" aria-hidden="true">
                    <svg className="gf-before__tick" viewBox="0 0 24 24" focusable="false">
                      <path d="M7 12.5l3.5 3.5L17.5 8.5" />
                    </svg>
                  </span>
                  <div>
                    <strong>{item.title}</strong>
                    <span>{item.text}</span>
                  </div>
                </li>
              ))}
            </ul>

          </div>
        </div>
      </section>

      <section id="safety" className="gf-care container">
        <SectionHeading
          title="Your money, looked after"
          text="What happens to the money between sending and receiving."
          reveal
        />
        <div className="gf-care__grid gf-care__grid--safety" data-gf-reveal="news">
          <article className="gf-care__card">
            <span className="gf-care__icon" aria-hidden="true">
              <MdVerified size={18} />
            </span>
            <h3 className="gf-care__card-title">Held in escrow</h3>
            <p className="gf-care__card-text">
              Funds are locked until claimed; you can reclaim them if the transfer expires unclaimed.
            </p>
          </article>
          <article className="gf-care__card">
            <span className="gf-care__icon" aria-hidden="true">
              <MdAccountBalanceWallet size={18} />
            </span>
            <h3 className="gf-care__card-title">Your wallet, your approval</h3>
            <p className="gf-care__card-text">Nothing leaves your wallet until you approve it.</p>
          </article>
          <article className="gf-care__card">
            <span className="gf-care__icon" aria-hidden="true">
              <MdChatBubble size={18} />
            </span>
            <h3 className="gf-care__card-title">If a payout fails</h3>
            <p className="gf-care__card-text">
              The recipient can retry, update their payout details or contact support.
            </p>
          </article>
          <article className="gf-care__card">
            <span className="gf-care__icon" aria-hidden="true">
              <MdReplay size={18} />
            </span>
            <h3 className="gf-care__card-title">Reclaim unclaimed funds</h3>
            <p className="gf-care__card-text">
              If it expires unclaimed, reclaim the full locked amount back to your wallet.
            </p>
          </article>
        </div>
      </section>

      <section id="faq" className="gf-faq">
        <div className="gf-faq__inner">
          <div className="gf-faq__heading" data-gf-reveal="fade">
            <h2 className="gf-faq__title">Questions people ask</h2>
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

      <section className="gf-cta">
        <div className="gf-cta__inner" data-gf-reveal="bg">
          <h2 className="gf-cta__title" data-gf-reveal="fade">
            Someone on your mind?
            <br />
            Send them something.
          </h2>
          <p className="gf-cta__text" data-gf-reveal="fade">
            Connect your wallet and send your first transfer.
          </p>
          <div className="gf-cta__buttons" data-gf-reveal="fade">
            <Button kind="primary" onClick={() => go(sendTarget)}>
              Send money <MdArrowForward size={16} />
            </Button>
            <Button kind="secondary" onClick={() => go("/business")}>
              For business
            </Button>
          </div>
        </div>
      </section>

      <SiteFooter
        go={go}
        dark={dark}
        description="Send crypto with one private link. They receive local money."
        showInstall
        columns={[
          {
            title: "Product",
            items: [
              { label: "Home", onClick: () => go("/") },
              { label: "For businesses", onClick: () => go("/business") },
              { label: "Coverage", onClick: () => go("/coverage") },
              { label: "Track transfer", onClick: () => go("/status") },
              { label: "How your money is protected", onClick: () => go("/protection") },
              { label: "Help", onClick: () => go("/help") },
            ],
          },
          {
            title: "Supported",
            items: [
              { label: "Available now: SOL and USDC on Solana." },
              { label: "Coming soon: Bitcoin and Ethereum." },
              { label: "More countries coming soon" },
            ],
          },
          {
            title: "Safety & Fees",
            items: [
              { label: "Fee disclosure", onClick: () => setLegal("fees") },
              { label: "Escrow with expiry" },
              { label: "Optional gift PIN" },
              { label: "Reclaim unclaimed transfers" },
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
