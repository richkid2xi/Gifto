import { Fragment, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useClient } from "@solana/react";
import { useConnectedWallet } from "@solana/kit-plugin-wallet/react";
import {
  MdAccountBalanceWallet,
  MdArrowForward,
  MdAutoAwesome,
  MdCardGiftcard,
  MdChatBubble,
  MdCheck,
  MdClose,
  MdFavorite,
  MdKeyboardArrowDown,
  MdMenu,
  MdPayments,
  MdSchedule,
  MdSend,
  MdStar,
  MdVerified,
} from "react-icons/md";
import { InstallAppButton } from "../components/InstallAppButton";
import {
  getLiveRates,
  getLiveMarketInsights,
  type LiveRates,
  type LiveMarketInsights,
  type GiftAsset,
} from "../lib/giftoApi";
import { mockServiceFeeRate, mockDeliveryFeeRate } from "../lib/mockAppData";
import { readSenderDisplayName } from "../lib/senderProfile";
import { type SolanaClient } from "../lib/solana/client";
import { UI_ENABLED_ASSETS } from "../lib/tokenRegistry";
import { Button, Modal, Logo, ThemeButton } from "../components/AppShared";
import { Button as GfButton } from "../components/ui/Button";
import { FeesPopup } from "./FeesPopup";
import { Card } from "../components/ui/Card";
import { Field } from "../components/ui/Field";
import { SectionHeading } from "../components/ui/SectionHeading";
import { StatusPill } from "../components/ui/StatusPill";
import "./landing.css";
import { testimonials } from "./testimonials";

const STEP_THRESHOLDS = [0.08, 0.42, 0.76] as const;

function clampProgress(value: number) {
  return Math.min(1, Math.max(0, value));
}

function StepsStepper({ onSendGift }: { onSendGift: () => void }) {
  const stepperRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, []);

  useEffect(() => {
    if (reducedMotion) {
      setProgress(1);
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
      setProgress(clampProgress(next));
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

  const effectiveProgress = reducedMotion ? 1 : progress;
  const lineProgress = clampProgress(
    (effectiveProgress - STEP_THRESHOLDS[0]) / (STEP_THRESHOLDS[2] - STEP_THRESHOLDS[0]),
  );
  const revealed = STEP_THRESHOLDS.map((threshold) => effectiveProgress >= threshold);
  const connectorFills = [
    clampProgress(
      (effectiveProgress - STEP_THRESHOLDS[0]) / (STEP_THRESHOLDS[1] - STEP_THRESHOLDS[0]),
    ),
    clampProgress(
      (effectiveProgress - STEP_THRESHOLDS[1]) / (STEP_THRESHOLDS[2] - STEP_THRESHOLDS[1]),
    ),
  ];

  return (
    <div
      className="gf-steps__stepper"
      ref={stepperRef}
      style={{ "--gf-steps-progress": lineProgress } as CSSProperties}
    >
      <div className="gf-steps__progress" aria-hidden="true">
        <span className="gf-steps__progress-fill" />
      </div>
      <div className="gf-steps__grid">
        <div className={`gf-step${revealed[0] ? " is-revealed" : ""}`}>
          <div className="gf-step__rail" aria-hidden="true">
            <span className={`gf-step__marker${revealed[0] ? " is-active" : ""}`}>1</span>
            <span className="gf-step__connector">
              <span
                className="gf-step__connector-fill"
                style={{ transform: `scaleY(${connectorFills[0]})` }}
              />
            </span>
          </div>
          <article className="gf-steps__card">
            <span className="gf-steps__icon" aria-hidden="true">
              <MdAccountBalanceWallet size={18} />
            </span>
            <h3 className="gf-steps__title">1. Connect your wallet</h3>
            <p className="gf-steps__text">Use a Solana wallet.</p>
            <div className="gf-steps__example gf-steps__example--lime">
              <span className="gf-steps__tag">Example</span>
              <span className="gf-steps__label">Connected</span>
              <strong className="gf-steps__value">13nb…2wXn</strong>
            </div>
          </article>
        </div>
        <div className={`gf-step${revealed[1] ? " is-revealed" : ""}`}>
          <div className="gf-step__rail" aria-hidden="true">
            <span className={`gf-step__marker${revealed[1] ? " is-active" : ""}`}>2</span>
            <span className="gf-step__connector">
              <span
                className="gf-step__connector-fill"
                style={{ transform: `scaleY(${connectorFills[1]})` }}
              />
            </span>
          </div>
          <article className="gf-steps__card">
            <span className="gf-steps__icon" aria-hidden="true">
              <MdSend size={18} />
            </span>
            <h3 className="gf-steps__title">2. Send the gift</h3>
            <p className="gf-steps__text">
              Choose SOL or USDC, enter the amount, optionally add a PIN and expiry, then approve
              it.
            </p>
            <div className="gf-steps__example gf-steps__example--coral">
              <span className="gf-steps__tag">Example</span>
              <span className="gf-steps__label">Birthday gift</span>
              <strong className="gf-steps__value">GH¢100.00</strong>
            </div>
          </article>
        </div>
        <div className={`gf-step${revealed[2] ? " is-revealed" : ""}`}>
          <div className="gf-step__rail" aria-hidden="true">
            <span className={`gf-step__marker${revealed[2] ? " is-active" : ""}`}>3</span>
          </div>
          <article className="gf-steps__card gf-steps__card--claim">
            <span className="gf-steps__icon" aria-hidden="true">
              <MdCheck size={18} />
            </span>
            <h3 className="gf-steps__title">3. They claim it</h3>
            <p className="gf-steps__text">
              Share the private link; they enter their mobile money number and receive cedis.
            </p>
            <GfButton variant="primary" onClick={onSendGift}>
              Send your first gift
            </GfButton>
          </article>
        </div>
      </div>
    </div>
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
  const [amount, setAmount] = useState(400);
  const [calcAsset, setCalcAsset] = useState<GiftAsset>("USDC");
  const [liveRates, setLiveRates] = useState<LiveRates | null>(null);
  const [marketInsights, setMarketInsights] = useState<LiveMarketInsights | null>(null);
  const [ratesLoading, setRatesLoading] = useState(true);
  const [ratesError, setRatesError] = useState("");
  const [legal, setLegal] = useState<"terms" | "privacy" | null>(null);
  const [feesOpen, setFeesOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [receiveLoaded, setReceiveLoaded] = useState(false);
  const [giveLoaded, setGiveLoaded] = useState(false);
  const receiveHandRef = useRef<HTMLImageElement>(null);
  const giveHandRef = useRef<HTMLImageElement>(null);
  const handsReady = receiveLoaded && giveLoaded;
  const siteRef = useRef<HTMLElement>(null);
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
  const sendGiftTarget = authenticated ? "/app" : "/connect";
  const accountName = walletAddress
    ? readSenderDisplayName(walletAddress) || connectedWallet?.wallet.name || ""
    : "";
  const avatarInitial = accountName.trim().charAt(0).toUpperCase() || "G";
  useEffect(() => {
    const receive = receiveHandRef.current;
    const give = giveHandRef.current;
    if (receive?.complete && receive.naturalWidth > 0) setReceiveLoaded(true);
    if (give?.complete && give.naturalWidth > 0) setGiveLoaded(true);
  }, []);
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
    let active = true;
    setRatesLoading(true);
    getLiveRates()
      .then((result) => {
        if (active) {
          setLiveRates(result);
          setRatesError("");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setRatesError(
            error instanceof Error ? error.message : "Live CoinGecko rates are unavailable.",
          );
        }
      })
      .finally(() => {
        if (active) setRatesLoading(false);
      });
    getLiveMarketInsights()
      .then((insights) => {
        if (active) setMarketInsights(insights);
      })
      .catch(() => {
        // Landing market insights card handles unavailable state gracefully.
      });
    return () => {
      active = false;
    };
  }, []);
  const serviceFee = Math.max(0, amount * mockServiceFeeRate);
  const deliveryEstimate = Math.max(0, amount * mockDeliveryFeeRate);
  const receive = Math.max(0, Math.round(amount - serviceFee - deliveryEstimate));
  const serviceFeePercent = mockServiceFeeRate * 100;
  const activeRate = liveRates ? Number(liveRates.rates[calcAsset]?.ghs) : null;
  const tokenEquivalent = activeRate && activeRate > 0 ? amount / activeRate : null;
  const tokenLabel =
    tokenEquivalent !== null
      ? `${tokenEquivalent.toFixed(calcAsset === "USDC" ? 2 : 4)} ${calcAsset}`
      : ratesLoading
        ? `Loading ${calcAsset} rate…`
        : `${calcAsset} rate unavailable`;
  const usdcLiveRate = liveRates ? Number(liveRates.rates.USDC?.ghs) : null;
  const usdcRateLabel =
    usdcLiveRate !== null && Number.isFinite(usdcLiveRate) && usdcLiveRate > 0
      ? `GH¢${usdcLiveRate.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : ratesLoading
        ? "Loading rate…"
        : "Rate unavailable";
  const faqs = [
    [
      "Does the person receiving need a wallet?",
      "No. They only need a Ghanaian mobile money number. Gifto supports MTN, Telecel and AT Money.",
    ],
    [
      "What happens if they do not claim it?",
      "The gift is held in escrow. When it expires unclaimed, you can reclaim the full locked amount.",
    ],
    [
      "What does Gifto charge?",
      `Gifto charges ${serviceFeePercent}% of the gift amount as a service fee. You see this fee before you sign.`,
    ],
    [
      "What if a payout fails?",
      "The recipient can try again or change their mobile money number, or contact support.",
    ],
    ["Is this real money?", "Not yet. Gifto currently runs on Solana Devnet, a test network."],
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
        <div className="gf-hero__inner container">
          <div className="gf-hero__copy">
            <span className="gf-hero__eyebrow">
              <span className="gf-hero__eyebrow-dot" aria-hidden="true" />
              Solana to Ghana cedis
            </span>
            <h1 className="gf-hero__title">Send money to anyone in Ghana.</h1>
            <h2 className="gf-hero__subtitle">
              They get <span className="gf-hero__accent">cedis</span>, not crypto.
            </h2>
            <p className="gf-hero__text">
              You fund the gift, we create a private link, and the person you choose receives Ghana
              cedis in their mobile money account.
            </p>
            <div className="gf-hero__buttons">
              <Button kind="mint" onClick={() => go(sendGiftTarget)}>
                Send a gift <MdArrowForward size={16} />
              </Button>
              <Button
                kind="secondary"
                onClick={() =>
                  document.querySelector("#how")?.scrollIntoView({ behavior: "smooth" })
                }
              >
                See how it works
              </Button>
              <InstallAppButton />
            </div>
          </div>
          <div className="gf-hero__visual">
            <div className="gf-hero__glow" aria-hidden="true" />
            <div className={`gf-hero__stage${handsReady ? " gf-hero__stage--ready" : ""}`}>
              <div className="gf-hero__hands">
                <img
                  ref={receiveHandRef}
                  src="/hand-receive.png"
                  alt="Two hands passing a wrapped gift"
                  width={1024}
                  height={595}
                  className="gf-hero__hand gf-hero__hand--receive"
                  onLoad={() => setReceiveLoaded(true)}
                  draggable={false}
                />
                <img
                  ref={giveHandRef}
                  src="/hand-give.png"
                  alt=""
                  width={1024}
                  height={595}
                  className="gf-hero__hand gf-hero__hand--give"
                  onLoad={() => setGiveLoaded(true)}
                  draggable={false}
                />
              </div>
              {usdcLiveRate !== null && Number.isFinite(usdcLiveRate) && usdcLiveRate > 0 && (
                <div className="gf-hero__card gf-hero__card--top">
                  <span className="gf-hero__card-label">Live rate · 1 USDC</span>
                  <strong className="gf-hero__card-value">{usdcRateLabel}</strong>
                </div>
              )}
              <div
                className="gf-hero__card gf-hero__card--bottom"
                aria-label="Mobile money delivery"
              >
                <span className="gf-hero__card-label">Mobile money delivery</span>
                <span className="gf-hero__card-divider" aria-hidden="true" />
                <span className="gf-hero__card-networks">
                  <span className="gf-hero__network gf-hero__network--tile gf-hero__network--mtn">
                    <img src="/networks/mtn.svg" alt="MTN" />
                  </span>
                  <span className="gf-hero__network gf-hero__network--tile gf-hero__network-name gf-hero__network-name--telecel">
                    Telecel
                  </span>
                  <span className="gf-hero__network gf-hero__network--tile gf-hero__network-name gf-hero__network-name--airteltigo">
                    <span className="gf-hero__airtel">Airtel</span>
                    <span className="gf-hero__tigo">Tigo</span>
                  </span>
                </span>
              </div>
            </div>
          </div>
        </div>
        <div className="gf-partners-strip container" aria-label="Our partners">
          <span className="gf-partners-strip__label">Our Partners</span>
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
                          src="/partners/supabase.svg"
                          alt={groupIndex === 0 && repeatIndex === 0 ? "Supabase" : ""}
                          className="gf-partners-strip__logo"
                        />
                        <span className="gf-partners-strip__name">Supabase</span>
                      </span>
                      <span className="gf-partners-strip__brand">
                        <img
                          src="/partners/phantom.svg"
                          alt={groupIndex === 0 && repeatIndex === 0 ? "Phantom" : ""}
                          className="gf-partners-strip__logo"
                        />
                        <span className="gf-partners-strip__name">Phantom</span>
                      </span>
                      <img
                        src="/partners/paystack.svg"
                        alt={groupIndex === 0 && repeatIndex === 0 ? "Paystack" : ""}
                        className="gf-partners-strip__logo"
                      />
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
                    </Fragment>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="gf-gifting container">
        <SectionHeading
          title="Gifting money, made personal"
          text="Choose an amount, say why, and follow it all the way."
          reveal
        />
        <div className="gf-gifting__grid" data-gf-reveal="fade">
          <Card title="Locked until claimed" icon={<MdVerified size={18} />}>
            <p className="gf-gifting__text">Your gift waits in escrow on Solana.</p>
            <div className="gf-gifting__example">
              <span className="gf-gifting__tag">Example</span>
              <span className="gf-gifting__label">Waiting to be claimed</span>
              <strong className="gf-gifting__value">GH¢165.00</strong>
            </div>
          </Card>
          <Card title="Priced in cedis" icon={<MdPayments size={18} />}>
            <p className="gf-gifting__text">Live GHS rates show what your gift is worth.</p>
            <div className="gf-gifting__example">
              <span className="gf-gifting__tag">Live</span>
              <span className="gf-gifting__label">1 USDC</span>
              <strong className="gf-gifting__value">{usdcRateLabel}</strong>
            </div>
          </Card>
          <Card title="Every step visible" icon={<MdSchedule size={18} />}>
            <p className="gf-gifting__text">See when a gift is sent, claimed and paid out.</p>
            <div className="gf-gifting__example">
              <span className="gf-gifting__tag">Example</span>
              <span className="gf-gifting__label">Latest update</span>
              <strong className="gf-gifting__value">Payout initiated</strong>
            </div>
          </Card>
        </div>
      </section>

      <section className="gf-occasions container">
        <SectionHeading
          title="A gift for every moment"
          text="Start with the occasion, then choose the amount."
          reveal
        />
        <div className="gf-occasions__grid" data-gf-reveal="stair">
          <button
            type="button"
            className="gf-occasions__card gf-occasions__card--lime"
            onClick={() => go("/connect")}
          >
            <span className="gf-occasions__icon" aria-hidden="true">
              <MdCardGiftcard size={18} />
            </span>
            <strong className="gf-occasions__title">Birthdays</strong>
            <span className="gf-occasions__text">Make their day from anywhere.</span>
          </button>
          <button
            type="button"
            className="gf-occasions__card gf-occasions__card--coral"
            onClick={() => go("/connect")}
          >
            <span className="gf-occasions__icon" aria-hidden="true">
              <MdFavorite size={18} />
            </span>
            <strong className="gf-occasions__title">Thank you</strong>
            <span className="gf-occasions__text">For the help you still remember.</span>
          </button>
          <button
            type="button"
            className="gf-occasions__card gf-occasions__card--green"
            onClick={() => go("/connect")}
          >
            <span className="gf-occasions__icon" aria-hidden="true">
              <MdAutoAwesome size={18} />
            </span>
            <strong className="gf-occasions__title">Congratulations</strong>
            <span className="gf-occasions__text">New job, graduation or wedding.</span>
          </button>
          <button
            type="button"
            className="gf-occasions__card gf-occasions__card--light"
            onClick={() => go("/connect")}
          >
            <span className="gf-occasions__icon" aria-hidden="true">
              <MdStar size={18} />
            </span>
            <strong className="gf-occasions__title">Just because</strong>
            <span className="gf-occasions__text">No reason needed.</span>
          </button>
        </div>
      </section>

      <section id="why" className="gf-why">
        <div className="gf-why__panel" data-gf-reveal="bg">
          <div className="gf-why__inner">
            <div className="gf-why__intro" data-gf-reveal="fade">
              <h2 className="gf-why__title">Why Gifto?</h2>
              <p className="gf-why__text">
                Sending crypto usually means copying long addresses and hoping it arrives. Gifto
                turns it into a gift your person can claim and use in cedis.
              </p>
              <GfButton variant="primary" onClick={() => go(sendGiftTarget)}>
                Send a gift
              </GfButton>
            </div>
            <div className="gf-why__points" data-gf-reveal="fade">
              <div className="gf-why__point">
                <h3 className="gf-why__point-title">It feels like a gift</h3>
                <p className="gf-why__point-text">
                  Add a message so it arrives as more than a transfer.
                </p>
              </div>
              <div className="gf-why__point">
                <h3 className="gf-why__point-title">It ends in cedis</h3>
                <p className="gf-why__point-text">
                  The receiver gets Ghana cedis by mobile money, no wallet needed.
                </p>
              </div>
              <div className="gf-why__point">
                <h3 className="gf-why__point-title">You stay in control</h3>
                <p className="gf-why__point-text">
                  Add an optional PIN, and reclaim the gift if it expires unclaimed.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="how" className="gf-steps container">
        <SectionHeading
          title="Three steps, no fuss"
          text="From your wallet to their hands."
          reveal
        />
        <StepsStepper onSendGift={() => go(sendGiftTarget)} />
      </section>

      <section className="gf-gifts container">
        <div className="gf-gifts__panel" data-gf-reveal="fade">
          <div className="gf-gifts__copy">
            <h2 className="gf-gifts__title">Every gift in one place</h2>
            <p className="gf-gifts__text">
              See your total gift value, each gift’s status and your recent activity.
            </p>
            <GfButton variant="primary" onClick={() => go("/app")}>
              Open your dashboard
            </GfButton>
          </div>
          <div className="gf-gifts__preview">
            <span className="gf-gifts__tag">Example</span>
            <div className="gf-gifts__total">
              <small>Total gift value</small>
              <strong>GH¢165.00</strong>
            </div>
            <div className="gf-gifts__row">
              <div>
                <strong>Ama</strong>
                <small>Birthday · Locked</small>
              </div>
              <strong>GH¢100.00</strong>
            </div>
            <div className="gf-gifts__row">
              <div>
                <strong>Kofi</strong>
                <small>Thank you · Claimed</small>
              </div>
              <strong>GH¢40.00</strong>
            </div>
            <div className="gf-gifts__row">
              <div>
                <strong>Esi</strong>
                <small>Just because · Paid out</small>
              </div>
              <strong>GH¢25.00</strong>
            </div>
          </div>
        </div>
      </section>

      <section className="gf-care container">
        <SectionHeading
          title="Your gift, looked after"
          text="What happens to the money between sending and receiving."
          reveal
        />
        <div className="gf-care__grid" data-gf-reveal="fade">
          <article className="gf-care__card">
            <span className="gf-care__icon" aria-hidden="true">
              <MdVerified size={18} />
            </span>
            <h3 className="gf-care__card-title">Held in escrow</h3>
            <p className="gf-care__card-text">
              Funds are locked until claimed; you can reclaim them if the gift expires unclaimed.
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
              The recipient can retry or change their mobile money number, or contact support.
            </p>
          </article>
        </div>
        <div className="gf-care__fee" data-gf-reveal="fade">
          <div className="gf-care__fee-copy">
            <h3 className="gf-care__fee-title">You approve the full cost.</h3>
            <p className="gf-care__fee-text">
              Gifto keeps {serviceFeePercent}% of each gift as a service fee. You see this fee
              before signing.
            </p>
            <div className="gf-care__chips">
              <span>Reclaim if unclaimed</span>
              <span>Optional PIN</span>
              <span>Itemised fees</span>
            </div>
          </div>
          <GfButton variant="primary" onClick={() => setFeesOpen(true)}>
            How fees work
          </GfButton>
        </div>
      </section>

      {testimonials.length > 0 && (
        <section className="gf-testimonials container">
          <div className="gf-testimonials__heading" data-gf-reveal="fade">
            <h2 className="gf-testimonials__title">What people say</h2>
            <p className="gf-testimonials__subtitle">How senders and receivers experience Gifto.</p>
          </div>
          <div className="gf-testimonials__grid" data-gf-reveal="fade">
            {testimonials.map((item, index) => (
              <article key={index} className="gf-testimonials__card">
                <p className="gf-testimonials__quote">“{item.quote}”</p>
                <div className="gf-testimonials__author">
                  <p className="gf-testimonials__name">{item.name}</p>
                  {item.role && <p className="gf-testimonials__role">{item.role}</p>}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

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
            Connect your wallet and send your first gift on Devnet.
          </p>
          <div className="gf-cta__buttons" data-gf-reveal="fade">
            <GfButton variant="primary" onClick={() => go(sendGiftTarget)}>
              Send a gift <MdArrowForward size={16} />
            </GfButton>
            <GfButton
              variant="secondary"
              onClick={() => document.querySelector("#how")?.scrollIntoView({ behavior: "smooth" })}
            >
              See how it works
            </GfButton>
          </div>
        </div>
      </section>
      <footer className="gf-footer">
        <div className="gf-footer__panel">
          <div className="gf-footer__top">
            <div className="gf-footer__brand">
              <Logo onClick={() => go("/")} />
              <p>
                Send money to Ghanaian mobile money accounts with one private link. Funded from a
                Solana wallet, received in cedis.
              </p>
              <InstallAppButton />
            </div>
            <div className="gf-footer__links">
              <div className="gf-footer__column">
                <strong>Product</strong>
                <button
                  onClick={() =>
                    document.querySelector("#how")?.scrollIntoView({ behavior: "smooth" })
                  }
                >
                  How it works
                </button>
                <button
                  onClick={() =>
                    document.querySelector("#why")?.scrollIntoView({ behavior: "smooth" })
                  }
                >
                  Why Gifto
                </button>
                <button
                  onClick={() =>
                    document.querySelector("#faq")?.scrollIntoView({ behavior: "smooth" })
                  }
                >
                  Questions & FAQ
                </button>
                <button onClick={() => go(sendGiftTarget)}>Send a gift</button>
              </div>
              <div className="gf-footer__column">
                <strong>Supported</strong>
                <span>MTN Mobile Money</span>
                <span>Telecel Cash</span>
                <span>AT Money</span>
                <span>SOL & USDC on Solana</span>
              </div>
              <div className="gf-footer__column">
                <strong>Safety & Fees</strong>
                <button onClick={() => setFeesOpen(true)}>Fee disclosure (2%)</button>
                <span>Escrow with expiry</span>
                <span>Optional gift PIN</span>
                <span>Reclaim unclaimed gifts</span>
              </div>
              <div className="gf-footer__column">
                <strong>Legal</strong>
                <button onClick={() => setLegal("terms")}>Terms of service</button>
                <button onClick={() => setLegal("privacy")}>Privacy policy</button>
              </div>
            </div>
          </div>
          <div className="gf-footer__bottom">
            <div className="gf-footer__meta">
              <span>Price data by CoinGecko</span>
              <span>Built on Solana</span>
              <span>Running on Solana Devnet</span>
            </div>
            <div className="gf-footer__copy">© 2026 Gifto</div>
          </div>
          <div className="gf-footer__watermark" aria-hidden="true">
            Gifto
          </div>
        </div>
      </footer>
      <FeesPopup
        open={feesOpen}
        onClose={() => setFeesOpen(false)}
        serviceFeePercent={serviceFeePercent}
      />
      {legal && (
        <Modal
          title={legal === "terms" ? "Terms of service" : "Privacy policy"}
          eyebrow="GIFTO · LEGAL"
          onClose={() => setLegal(null)}
          footer={<Button onClick={() => setLegal(null)}>I understand</Button>}
        >
          {legal === "terms" && (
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
                Gifto’s {serviceFeePercent}% service fee and any estimated delivery costs are shown
                before approval and included in your final quote.
              </p>
            </div>
          )}
          {legal === "privacy" && (
            <div className="legal-copy">
              <p>
                Gifto collects only the information required to create, deliver and support a gift.
              </p>
              <h3>Information we use</h3>
              <p>
                This can include wallet addresses, recipient names, mobile money numbers,
                transaction references and support messages.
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
        </Modal>
      )}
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
  const [scrolled, setScrolled] = useState(() => window.scrollY > 24);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      const y = window.scrollY;
      setScrolled((current) => {
        if (!current && y > 40) return true;
        if (current && y < 12) return false;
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
    <header className={`gf-header ${scrolled ? "gf-header--scrolled" : ""}`}>
      <div className="gf-header__inner container">
        <Logo onClick={() => go("/")} />
        <nav
          className={`gf-header__pill ${open ? "gf-header__pill--open" : ""}`}
          aria-label="Primary"
        >
          <a href="#how" onClick={() => setOpen(false)}>
            How it works
          </a>
          <a href="#why" onClick={() => setOpen(false)}>
            Why Gifto
          </a>
          <a href="#faq" onClick={() => setOpen(false)}>
            FAQ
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
            onClick={() => setOpen(!open)}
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
          <a href="#why" onClick={() => setOpen(false)}>
            Why Gifto
          </a>
          <a href="#faq" onClick={() => setOpen(false)}>
            FAQ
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
