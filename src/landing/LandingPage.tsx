import { Fragment, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useClient } from "@solana/react";
import { useConnectedWallet } from "@solana/kit-plugin-wallet/react";
import {
  MdAccountBalanceWallet,
  MdLink,
  MdArrowForward,
  MdCelebration,
  MdCheck,
  MdClose,
  MdFavorite,
  MdHome,
  MdLocalHospital,
  MdMenu,
  MdOutlineAccountBalance,
  MdOutlinePayments,
  MdOutlinePublic,
  MdPayments,
  MdPhoneAndroid,
  MdSchool,
  MdSend,
  MdStorefront,
} from "react-icons/md";
import { SiBitcoin, SiEthereum } from "react-icons/si";
import { InstallAppButton } from "../components/InstallAppButton";
import { readSenderDisplayName } from "../lib/senderProfile";
import { type SolanaClient } from "../lib/solana/client";
import { Button, StaavloLogo, ThemeButton } from "../components/AppShared";
import { Button as GfButton } from "../components/ui/Button";
import { SectionHeading } from "../components/ui/SectionHeading";
import { SiteFooter } from "./SiteFooter";
import LegalModal from "../legal/LegalModal";
import { HeroPayment } from "./HeroPayment";
import { HeroGridTrail } from "./HeroGridTrail";
import { useCardLight } from "./useCardLight";
import { useHeroFloat } from "./useHeroFloat";
import "./landing.css";

export function StretchHeadline({ text, className }: { text: string; className?: string }) {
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

export default function LandingPage({
  go,
  dark,
  setDark,
}: {
  go: (to: string) => void;
  dark: boolean;
  setDark: (v: boolean) => void;
}) {
  const siteRef = useRef<HTMLElement>(null);
  const [legal, setLegal] = useState<"terms" | "privacy" | "fees" | null>(null);
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const client = useClient<SolanaClient>();
  const connectedWallet = useConnectedWallet(client);
  const walletAddress = connectedWallet?.account.address;
  const authenticated = Boolean(walletAddress);
  const accountName = walletAddress
    ? readSenderDisplayName(walletAddress) || connectedWallet?.wallet.name || ""
    : "";
  const avatarInitial = accountName.trim().charAt(0).toUpperCase() || "S";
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
    const root = siteRef.current;
    if (!root) return;
    const removeParallax = () => {
      root.style.removeProperty("--gf-hero-parallax");
      root.style.removeProperty("--gf-footer-parallax");
    };
    if (reducedMotion) {
      removeParallax();
      return;
    }
    const phone = window.matchMedia("(max-width: 767px)");
    let frame = 0;
    const update = () => {
      if (phone.matches) {
        removeParallax();
        return;
      }
      const heroOffset = Math.min(32, Math.max(0, window.scrollY * 0.08));
      root.style.setProperty("--gf-hero-parallax", `${heroOffset.toFixed(2)}px`);
      const watermark = root.querySelector<HTMLElement>(".gf-footer__watermark");
      if (watermark) {
        const rect = watermark.getBoundingClientRect();
        const relative = rect.top + rect.height / 2 - window.innerHeight / 2;
        const footerOffset = Math.max(-22, Math.min(22, -relative * 0.06));
        root.style.setProperty("--gf-footer-parallax", `${footerOffset.toFixed(2)}px`);
      }
    };
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    phone.addEventListener?.("change", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      phone.removeEventListener?.("change", onScroll);
      cancelAnimationFrame(frame);
      removeParallax();
    };
  }, [reducedMotion]);
  useEffect(() => {
    const root = siteRef.current;
    if (!root) return;
    const hero = root.querySelector<HTMLElement>(".gf-hero");
    if (!hero) return;
    const setDefault = () => {
      hero.style.setProperty("--gf-hero-glow-x", "50%");
      hero.style.setProperty("--gf-hero-glow-y", "42%");
    };
    setDefault();
    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const finePointer =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: fine)").matches;
    if (reduced || !finePointer) return;
    const onMove = (event: PointerEvent) => {
      const rect = hero.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * 100;
      const y = ((event.clientY - rect.top) / rect.height) * 100;
      hero.style.setProperty("--gf-hero-glow-x", `${x.toFixed(2)}%`);
      hero.style.setProperty("--gf-hero-glow-y", `${y.toFixed(2)}%`);
    };
    hero.addEventListener("pointermove", onMove);
    return () => hero.removeEventListener("pointermove", onMove);
  }, [reducedMotion]);
  useHeroFloat(siteRef, reducedMotion);
  useCardLight(siteRef, reducedMotion);
  const uses = [
    {
      icon: <MdFavorite size={22} />,
      title: "Family support",
      text: "Send money for food, transport and daily needs.",
    },
    {
      icon: <MdHome size={22} />,
      title: "Rent",
      text: "Help with rent and housing costs.",
    },
    {
      icon: <MdSchool size={22} />,
      title: "School fees",
      text: "Pay school costs for family or friends.",
    },
    {
      icon: <MdPayments size={22} />,
      title: "Bills",
      text: "Cover power, water and other bills.",
    },
    {
      icon: <MdCelebration size={22} />,
      title: "Gifts",
      text: "Send money for birthdays and celebrations.",
    },
    {
      icon: <MdStorefront size={22} />,
      title: "Freelance work",
      text: "Pay freelancers and service providers.",
    },
    {
      icon: <MdLocalHospital size={22} />,
      title: "Emergencies",
      text: "Send help fast when it is needed most.",
    },
    {
      icon: <MdAccountBalanceWallet size={22} />,
      title: "Team pay",
      text: "Pay your whole team in one run.",
      note: "Coming soon",
    },
  ];
  const roadmap = [
    {
      icon: <MdOutlinePublic size={22} />,
      title: "More countries",
      text: "New places to receive money.",
    },
    {
      icon: <MdOutlineAccountBalance size={22} />,
      title: "Bank payout",
      text: "Pay to bank accounts.",
    },
    {
      icon: <MdOutlinePayments size={22} />,
      title: "Payroll",
      text: "Pay your team in one run.",
    },
    {
      icon: <SiEthereum size={22} />,
      title: "Ethereum",
      text: "Send from Ethereum wallets.",
    },
    {
      icon: <SiBitcoin size={22} />,
      title: "Bitcoin",
      text: "Send from Bitcoin wallets.",
    },
  ];
  return (
    <main ref={siteRef} className={`site ${dark ? "dark" : ""}`}>
      <PublicNav
        go={go}
        dark={dark}
        setDark={setDark}
        authenticated={authenticated}
        avatarInitial={avatarInitial}
        accountName={accountName}
      />
      <section className="gf-hero">
        <HeroGridTrail reducedMotion={reducedMotion} />
        <div className="gf-hero__inner container gf-hero__inner--landing">
          <div className="gf-hero__copy">
            <StretchHeadline
              className="gf-hero__title gf-hero__title--stretch"
              text="Send crypto, they receive local money."
            />
            <p className="gf-hero__text">
              Pay with crypto from your wallet, share a private link, and the person you choose
              receives local money.
            </p>
            <div className="gf-hero__buttons">
              <Button kind="mint" onClick={() => go("/people")}>
                Send money <MdArrowForward size={16} />
              </Button>
              <Button kind="secondary" onClick={() => go("/business")}>
                Pay your team <MdArrowForward size={16} />
              </Button>
            </div>
          </div>
          <div className="gf-hero__visual">
            <div className="gf-hero__glow" aria-hidden="true" />
            <HeroPayment reducedMotion={reducedMotion} />
          </div>
        </div>
        <div className="gf-partners-strip container" aria-label="Built with" data-gf-reveal="fade">
          <span className="gf-partners-strip__label">Built on</span>
          <div className="gf-partners-strip__viewport">
            <div className="gf-partners-strip__track">
              {[0, 1].map((groupIndex) => (
                <div
                  key={groupIndex}
                  className="gf-partners-strip__group"
                  aria-hidden={groupIndex === 1 || undefined}
                >
                  {[0, 1].map((repeatIndex) => (
                    <Fragment key={repeatIndex}>
                      <span className="gf-partners-strip__brand">
                        <img
                          src="/partners/phantom.svg"
                          alt={groupIndex === 0 && repeatIndex === 0 ? "Phantom" : ""}
                          className="gf-partners-strip__logo"
                        />
                        <span className="gf-partners-strip__name">Phantom</span>
                      </span>
                      <img
                        src="/partners/solflare.svg"
                        alt={groupIndex === 0 && repeatIndex === 0 ? "Solflare" : ""}
                        className="gf-partners-strip__logo"
                      />
                      <img
                        src="/partners/backpack.svg"
                        alt={groupIndex === 0 && repeatIndex === 0 ? "Backpack" : ""}
                        className="gf-partners-strip__logo"
                      />
                      <img
                        src="/partners/solana.svg"
                        alt={groupIndex === 0 && repeatIndex === 0 ? "Solana" : ""}
                        className="gf-partners-strip__logo"
                      />
                      <span className="gf-partners-strip__brand">
                        <img
                          src="/partners/coingecko.svg"
                          alt={groupIndex === 0 && repeatIndex === 0 ? "CoinGecko" : ""}
                          className="gf-partners-strip__logo"
                        />
                        <span className="gf-partners-strip__name">CoinGecko</span>
                      </span>
                    </Fragment>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="gf-paths container">
        <SectionHeading
          title="Choose your path"
          text="Send as a person or pay as a business."
          reveal
        />
        <div className="gf-paths__grid">
          <article className="gf-path gf-path--people" data-gf-reveal="fade">
            <span className="gf-path__icon" aria-hidden="true">
              <MdSend size={24} />
            </span>
            <span className="gf-path__kicker">For people</span>
            <h3 className="gf-path__title">Send money</h3>
            <p className="gf-path__text">Send with a link. No sign-up needed.</p>
            <ul className="gf-path__points">
              <li>
                <MdCheck size={16} aria-hidden="true" />
                Send for family, school, rent or bills.
              </li>
              <li>
                <MdCheck size={16} aria-hidden="true" />
                Connect your wallet and enter an amount.
              </li>
              <li>
                <MdCheck size={16} aria-hidden="true" />
                They claim it as local money. No crypto wallet needed.
              </li>
            </ul>
            <Button kind="primary" onClick={() => go("/people")}>
              Send money <MdArrowForward size={16} />
            </Button>
          </article>
          <article
            className="gf-path gf-path--business"
            data-gf-reveal="fade"
            style={{ "--gf-reveal-delay": "90ms" } as CSSProperties}
          >
            <span className="gf-path__icon" aria-hidden="true">
              <MdPayments size={24} />
            </span>
            <span className="gf-path__kicker">For businesses</span>
            <h3 className="gf-path__title">Pay your team</h3>
            <p className="gf-path__text">Pay your team in one run. Payroll coming soon.</p>
            <ul className="gf-path__points">
              <li>
                <MdCheck size={16} aria-hidden="true" />
                Add your staff and their payment details.
              </li>
              <li>
                <MdCheck size={16} aria-hidden="true" />
                Staff confirm their details before payday.
              </li>
              <li>
                <MdCheck size={16} aria-hidden="true" />
                Payroll is coming soon.
              </li>
            </ul>
            <Button kind="mint" onClick={() => go("/business")}>
              Pay your team <MdArrowForward size={16} />
            </Button>
          </article>
        </div>
      </section>

      <section id="countries" className="gf-countries container">
        <SectionHeading title="How they get paid" text="Local money, sent where they can use it." reveal />
        <div className="gf-countries__grid">
          <article className="gf-country gf-country--live" data-gf-reveal="fade">
            <div className="gf-country__head">
              <span className="gf-country__flag-wrap" aria-hidden="true">
                <MdPhoneAndroid size={20} />
              </span>
              <div>
                <h3 className="gf-country__title">Mobile money</h3>
                <span className="gf-country__status">Available</span>
              </div>
            </div>
            <p className="gf-country__text">
              Straight to their mobile money account.
            </p>
          </article>
          <article
            className="gf-country gf-country--soon"
            data-gf-reveal="fade"
            style={{ "--gf-reveal-delay": "90ms" } as CSSProperties}
          >
            <div className="gf-country__head">
              <span className="gf-country__flag-wrap" aria-hidden="true">
                <MdOutlineAccountBalance size={20} />
              </span>
              <div>
                <h3 className="gf-country__title">Bank payout</h3>
                <span className="gf-country__status">Coming soon</span>
              </div>
            </div>
            <p className="gf-country__text">Straight to their bank account.</p>
          </article>
        </div>
      </section>

      <section id="uses" className="gf-uses container">
        <SectionHeading
          title="What you can send money for"
          text="For everyday needs, work and big moments."
          reveal
        />
        <div className="gf-uses__grid" data-gf-reveal="stair">
          {uses.map((use) => (
            <article key={use.title} className="gf-use" tabIndex={0}>
              <span className="gf-use__icon" aria-hidden="true">
                {use.icon}
              </span>
              <div className="gf-use__body">
                <span className="gf-use__bar" aria-hidden="true" />
                <h3 className="gf-use__title">
                  {use.title}
                  {use.note ? <span className="gf-use__note">{use.note}</span> : null}
                </h3>
                <p className="gf-use__text">{use.text}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section id="how" className="gf-flow container">
        <SectionHeading
          title="How your money travels"
          text="From crypto in your wallet to local money in their hands."
          reveal
        />
        <div className="gf-flow__board" data-gf-reveal="fade">
          <ol className="gf-flow__steps">
            <li className="gf-flow__node">
              <span className="gf-flow__icon" aria-hidden="true">
                <MdAccountBalanceWallet size={24} />
              </span>
              <h3>You send crypto</h3>
              <p>Straight from your wallet.</p>
            </li>
            <li className="gf-flow__link" aria-hidden="true">
              <span className="gf-flow__track">
                <span className="gf-flow__line" />
                <span className="gf-flow__dot" />
              </span>
            </li>
            <li className="gf-flow__node gf-flow__node--center">
              <span className="gf-flow__icon gf-flow__icon--mark" aria-hidden="true">
                <img src={dark ? "/staavlo-mark-light.svg" : "/staavlo-mark.svg"} alt="" />
              </span>
              <h3>Staavlo converts</h3>
              <p>We turn it into local money.</p>
            </li>
            <li className="gf-flow__link" aria-hidden="true">
              <span className="gf-flow__track">
                <span className="gf-flow__line" />
                <span className="gf-flow__dot" />
              </span>
            </li>
            <li className="gf-flow__node">
              <span className="gf-flow__icon" aria-hidden="true">
                <MdPhoneAndroid size={24} />
              </span>
              <h3>They receive local money</h3>
              <p>Paid to their local account.</p>
            </li>
          </ol>
        </div>
      </section>

      <section id="next" className="gf-next container">
        <SectionHeading
          title="What's next"
          text="More countries, payout options and wallets are on the way."
          reveal
        />
        <ol className="gf-next__timeline" data-gf-reveal="line">
          {roadmap.map((item, index) => (
            <li
              key={item.title}
              className="gf-next__item"
              data-gf-reveal="fade"
              style={{ "--gf-reveal-delay": `${300 + index * 160}ms` } as CSSProperties}
            >
              <span className="gf-next__icon" aria-hidden="true">
                {item.icon}
              </span>
              <div className="gf-next__body">
                <h3>{item.title}</h3>
                <p>{item.text}</p>
                <span className="gf-next__note">Coming soon</span>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section id="why" className="gf-why">
        <div className="gf-why__panel" data-gf-reveal="bg">
          <div className="gf-why__inner">
            <div className="gf-why__intro" data-gf-reveal="fade">
              <h2 className="gf-why__title">Why Staavlo?</h2>
              <p className="gf-why__text">
                Sending crypto usually means copying long addresses and hoping it arrives. Staavlo
                makes it a simple link for one person, or a single payroll run for your team, paid
                out in local money.
              </p>
            </div>
            <div className="gf-why__points">
              <div
                className="gf-why__point"
                data-gf-reveal="reason"
                style={{ "--gf-reveal-delay": "0ms" } as CSSProperties}
              >
                <h3 className="gf-why__point-title">Simple for the sender</h3>
                <p className="gf-why__point-text">
                  Share one link, or pay your whole team in one run.
                </p>
              </div>
              <div
                className="gf-why__point"
                data-gf-reveal="reason"
                style={{ "--gf-reveal-delay": "220ms" } as CSSProperties}
              >
                <h3 className="gf-why__point-title">Local money on arrival</h3>
                <p className="gf-why__point-text">
                  They get local money. No crypto wallet needed.
                </p>
              </div>
              <div
                className="gf-why__point"
                data-gf-reveal="reason"
                style={{ "--gf-reveal-delay": "440ms" } as CSSProperties}
              >
                <h3 className="gf-why__point-title">You stay in control</h3>
                <p className="gf-why__point-text">
                  Add an optional PIN, and reclaim any transfer that expires unclaimed.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="gf-cta">
        <div className="gf-cta__inner" data-gf-reveal="bg">
          <div className="gf-cta__grid">
            <div className="gf-cta__left">
              <h2 className="gf-cta__title" data-gf-reveal="fade">
                Send money, the simple way.
              </h2>
              <p className="gf-cta__text" data-gf-reveal="fade">
                Connect your wallet, enter an amount and share one private link. They get it in
                local money.
              </p>
              <div className="gf-cta__buttons" data-gf-reveal="fade">
                <GfButton variant="primary" onClick={() => go("/people")}>
                  Send money <MdArrowForward size={16} />
                </GfButton>
                <GfButton variant="secondary" onClick={() => go("/business")}>
                  Pay your team <MdArrowForward size={16} />
                </GfButton>
              </div>
            </div>
            <div className="gf-cta__panel" data-gf-reveal="fade">
              <h3 className="gf-cta__panel-title">Before you start</h3>
              <ul className="gf-cta__list">
                <li>
                  <MdAccountBalanceWallet size={20} aria-hidden="true" />
                  <span>A supported crypto wallet</span>
                </li>
                <li>
                  <MdPhoneAndroid size={20} aria-hidden="true" />
                  <span>The recipient's payout details</span>
                </li>
                <li>
                  <MdLink size={20} aria-hidden="true" />
                  <span>A private link you can share in any chat</span>
                </li>
              </ul>
            </div>
          </div>
          <div className="gf-cta__divider" aria-hidden="true" />
          <p className="gf-cta__row" data-gf-reveal="fade">
            More places are being added · More payout options coming
          </p>
        </div>
      </section>
      <SiteFooter
        go={go}
        dark={dark}
        description="Send crypto from anywhere. Recipients receive local money across Africa."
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
            title: "Supported",
            items: [
              { label: "Available now: SOL and USDC on Solana." },
              { label: "Coming soon: Bitcoin and Ethereum." },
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
        showInstall
      />
      {legal && <LegalModal type={legal} onClose={() => setLegal(null)} />}
    </main>
  );
}

function AccountAvatarLink({
  go,
  initial,
  name,
  className = "",
}: {
  go: (to: string) => void;
  initial: string;
  name: string;
  className?: string;
}) {
  return (
    <a
      href="/app"
      className={`gf-avatar-link${className ? ` ${className}` : ""}`}
      aria-label={name ? `Open your dashboard, ${name}` : "Open your dashboard"}
      onClick={(event) => {
        event.preventDefault();
        go("/app");
      }}
    >
      <span className="gf-avatar-link__circle" aria-hidden="true">
        {initial}
      </span>
    </a>
  );
}

function PublicNav({
  go,
  dark,
  setDark,
  authenticated,
  avatarInitial,
  accountName,
}: {
  go: (to: string) => void;
  dark: boolean;
  setDark: (v: boolean) => void;
  authenticated: boolean;
  avatarInitial: string;
  accountName: string;
}) {
  const [open, setOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    document.body.classList.toggle("gf-mobile-menu-open", open);
    if (open) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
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
  const [scrolled, setScrolled] = useState(() => window.scrollY > 10);
  const navSections = [
    { id: "uses", label: "What it's for" },
    { id: "how", label: "How it works" },
    { id: "why", label: "Why Staavlo" },
  ];
  const jumpTo = (id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    const reduce =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };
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
          <header
        ref={headerRef}
        className={`gf-header ${scrolled ? "gf-header--scrolled" : ""} ${open ? "gf-header--open" : ""}`}
      >
      <div className="gf-header__inner container">
        <StaavloLogo onClick={() => go("/")} dark={dark} />
        <nav
          className={`gf-header__pill ${open ? "gf-header__pill--open" : ""}`}
          aria-label="Primary"
        >
          {navSections.map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              onClick={(event) => {
                event.preventDefault();
                setOpen(false);
                jumpTo(section.id);
              }}
            >
              {section.label}
            </a>
          ))}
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
            <AccountAvatarLink
              className="gf-header__account"
              go={go}
              initial={avatarInitial}
              name={accountName}
            />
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
          {navSections.map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              onClick={(event) => {
                event.preventDefault();
                setOpen(false);
                jumpTo(section.id);
              }}
            >
              {section.label}
            </a>
          ))}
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
            <AccountAvatarLink go={go} initial={avatarInitial} name={accountName} />
          ) : (
            <Button onClick={() => go("/connect")}>
              Launch app <MdArrowForward size={16} />
            </Button>
          )}
        </div>
      )}
    </header>
  );
}
