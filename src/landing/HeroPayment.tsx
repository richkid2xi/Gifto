const CARD_CURRENCIES = ["NGN", "GHS", "KES", "XOF", "RWF"];

export function CheckBadge({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="9" fill="#a8e85c" />
      <path
        d="M6.2 10.2l2.6 2.6 5-5.4"
        fill="none"
        stroke="#0f2b21"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Floating payout card over the hero photo. It is real HTML glass (backdrop blur),
 * so it stays sharp and picks up the hero background behind it.
 */
export function HeroPayoutCard() {
  return (
    <div className="hero-payout-card" aria-hidden="true">
      <span className="hero-payout-card__badge">
        <CheckBadge className="hero-payout-card__badge-icon" />
        Payout Received
      </span>
      <div className="hero-payout-card__row">
        <strong className="hero-payout-card__title">
          Local
          <br />
          Currency
        </strong>
        <span className="hero-payout-card__currencies">
          {CARD_CURRENCIES.map((code, index) => (
            <span key={code}>
              {code}
              {index < CARD_CURRENCIES.length - 1 && (
                <i className="hero-payout-card__dot" aria-hidden="true">
                  ·
                </i>
              )}
            </span>
          ))}
          <svg className="hero-payout-card__caret" viewBox="0 0 10 6" aria-hidden="true">
            <path d="M1 1l4 4 4-4" fill="currentColor" />
          </svg>
        </span>
      </div>
      <p className="hero-payout-card__sub">Instant payout via Mobile Money &amp; Bank</p>
      <div className="hero-payout-card__footer">
        <CheckBadge className="hero-payout-card__footer-icon" />
        Claimed instantly via Staavlo Link
      </div>
    </div>
  );
}

export function HeroPayment({ reducedMotion: _reducedMotion }: { reducedMotion: boolean }) {
  return (
    <div className="gf-hero__payment gf-hero__payment--visible">
      <div className="gf-hero__payment-float">
        <img
          src="/staavlo-landing-hero.webp"
          srcSet="/staavlo-landing-hero-520.webp 520w, /staavlo-landing-hero-640.webp 640w, /staavlo-landing-hero.webp 1000w"
          sizes="(max-width: 767px) 88vw, 460px"
          alt="A smiling woman in a green Staavlo shirt using her phone to receive a local currency payout"
          width={1000}
          height={1252}
          className="gf-hero__payment-image"
          fetchPriority="high"
          draggable={false}
        />
        <HeroPayoutCard />
      </div>
    </div>
  );
}
