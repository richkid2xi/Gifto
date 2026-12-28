import { useEffect, useRef, useState } from "react";

export function HeroPayment({ reducedMotion }: { reducedMotion: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [visible, setVisible] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [ready, setReady] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  const visibleRef = useRef(false);
  const finishedRef = useRef(false);
  const hiddenRef = useRef(
    typeof document !== "undefined" ? document.hidden : false,
  );
  const lastRef = useRef(performance.now());
  const accRef = useRef(0);

  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.2 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (imgRef.current?.complete) setImageLoaded(true);
  }, []);

  useEffect(() => {
    const handler = () => {
      hiddenRef.current = document.hidden;
      lastRef.current = performance.now();
    };
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, []);

  useEffect(() => {
    if (reducedMotion || !visible || !imageLoaded) return;
    const timer = window.setTimeout(() => setReady(true), 700);
    return () => window.clearTimeout(timer);
  }, [reducedMotion, visible, imageLoaded]);

  useEffect(() => {
    if (reducedMotion || !ready) return;
    let rafId = 0;
    const tick = (now: number) => {
      if (finishedRef.current) return;
      const running = visibleRef.current && !hiddenRef.current;
      if (running) {
        accRef.current += (now - lastRef.current) / 1000;
        if (accRef.current >= 4.4) {
          accRef.current = 4.4;
          finishedRef.current = true;
        }
        setElapsed(accRef.current);
      }
      lastRef.current = now;
      if (!finishedRef.current) rafId = requestAnimationFrame(tick);
    };
    lastRef.current = performance.now();
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [reducedMotion, ready]);

  const containerClass = `gf-hero__payment ${visible ? "gf-hero__payment--visible" : ""} ${
    reducedMotion ? "gf-hero__payment--reduced" : ""
  }`;

  if (reducedMotion) {
    return (
      <div ref={containerRef} className={containerClass}>
        <div className="gf-hero__payment-float">
          <img
            ref={imgRef}
            src="/hero-payment-sharp.png"
            alt="A person holding a smartphone with a blank screen"
            width={1411}
            height={1529}
            className="gf-hero__payment-image"
            draggable={false}
            onLoad={() => setImageLoaded(true)}
          />
          <div
            className="gf-hero__payment-screen"
            aria-hidden="true"
            role="presentation"
          >
            <div className="gf-payment-layer gf-payment-layer--final is-active">
              <div className="hp-final-group">
                <div className="hp-circle hp-circle--static">
                  <svg
                    viewBox="0 0 24 24"
                    className="hp-tick-svg"
                    aria-hidden="true"
                  >
                    <path
                      d="M7 12.5l3.2 3.2L17 9"
                      className="hp-tick-mark hp-tick-mark--done"
                    />
                  </svg>
                </div>
                <div className="hp-status">Payment sent</div>
                <div className="hp-amount">GH¢500.00</div>
                <div className="hp-to">To Ama</div>
                <div className="hp-method">Mobile money</div>
              </div>
              <button
                type="button"
                tabIndex={-1}
                className="hp-btn hp-btn--done"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const e = elapsed;
  const sendActive = e < 1.5;
  const pressActive = e >= 1.2 && e < 1.5;
  const sendingActive = e >= 1.5 && e < 3.2;
  const successActive = e >= 3.2 && e < 4.0;
  const finalActive = e >= 4.0;

  const progress = sendingActive
    ? Math.min(1, Math.max(0, (e - 1.5) / 1.7))
    : e >= 3.2
      ? 1
      : 0;

  const fadeItem = (threshold: number): React.CSSProperties => ({
    opacity: e >= threshold ? 1 : 0,
    transform: e >= threshold ? "translateY(0)" : "translateY(4cqw)",
    transition: "opacity 0.25s ease, transform 0.25s ease",
  });

  return (
    <div ref={containerRef} className={containerClass}>
      <div className="gf-hero__payment-float">
        <img
          ref={imgRef}
          src="/hero-payment-sharp.png"
          alt="A person holding a smartphone with a blank screen"
          width={1411}
          height={1529}
          className="gf-hero__payment-image"
          draggable={false}
          onLoad={() => setImageLoaded(true)}
        />
        <div
          className="gf-hero__payment-screen"
          aria-hidden="true"
          role="presentation"
        >
          <div
            className={`gf-payment-layer gf-payment-layer--send ${
              sendActive ? "is-active" : ""
            }`}
          >
            <div className="hp-brand">
              <img
                src="/staavlo-mark.svg"
                alt=""
                className="hp-mark"
                aria-hidden="true"
              />
              <span className="hp-brand-name">Staavlo</span>
            </div>
            <div className="hp-send-middle">
              <div className="hp-amount">GH¢500.00</div>
              <div className="hp-to">To Ama</div>
            </div>
            <button
              type="button"
              tabIndex={-1}
              className={`hp-btn hp-btn--send ${pressActive ? "is-pressed" : ""}`}
            >
              Send
              <span className="hp-ripple" aria-hidden="true" />
            </button>
          </div>

          <div
            className={`gf-payment-layer gf-payment-layer--sending ${
              sendingActive ? "is-active" : ""
            }`}
          >
            <div className="hp-ring" aria-hidden="true" />
            <div className="hp-sending">Sending…</div>
            <div className="hp-progress" aria-hidden="true">
              <div
                className="hp-progress__fill"
                style={{ width: `${progress * 100}%` }}
              />
            </div>
          </div>

          <div
            className={`gf-payment-layer gf-payment-layer--success ${
              successActive ? "is-active" : ""
            }`}
          >
            <div className="hp-circle hp-circle--pop">
              <svg
                viewBox="0 0 24 24"
                className="hp-tick-svg"
                aria-hidden="true"
              >
                <path
                  d="M7 12.5l3.2 3.2L17 9"
                  className="hp-tick-mark hp-tick-mark--draw"
                />
              </svg>
            </div>
          </div>

          <div
            className={`gf-payment-layer gf-payment-layer--final ${
              finalActive ? "is-active" : ""
            }`}
          >
            <div className="hp-final-group">
              <div className="hp-circle hp-circle--static">
                <svg
                  viewBox="0 0 24 24"
                  className="hp-tick-svg"
                  aria-hidden="true"
                >
                  <path
                    d="M7 12.5l3.2 3.2L17 9"
                    className="hp-tick-mark hp-tick-mark--done"
                  />
                </svg>
              </div>
              <div className="hp-status" style={fadeItem(4.0)}>
                Payment sent
              </div>
              <div className="hp-amount" style={fadeItem(4.1)}>
                GH¢500.00
              </div>
              <div className="hp-to" style={fadeItem(4.2)}>
                To Ama
              </div>
              <div className="hp-method" style={fadeItem(4.3)}>
                Mobile money
              </div>
            </div>
            <button
              type="button"
              tabIndex={-1}
              className="hp-btn hp-btn--done"
              style={fadeItem(4.4)}
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}