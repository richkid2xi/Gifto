export function HeroPayment({ reducedMotion: _reducedMotion }: { reducedMotion: boolean }) {
  return (
    <div className="gf-hero__payment gf-hero__payment--visible">
      <div className="gf-hero__payment-float">
        <img
          src="/hero-payment-sharp.png"
          alt="A smiling man in a white Staavlo shirt holding up a smartphone"
          width={1411}
          height={1529}
          className="gf-hero__payment-image"
          draggable={false}
        />
        <div
          className="gf-hero__payment-screen gf-hero__payment-screen--white"
          aria-hidden="true"
          role="presentation"
        >
          <div className="hp-static-screen">
            <img src="/staavlo-mark.svg" alt="" className="hp-static-logo-only" />
          </div>
        </div>
      </div>
    </div>
  );
}
