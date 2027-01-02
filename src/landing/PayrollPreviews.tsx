import { useEffect, useRef, useState } from "react";
import { MdAccountBalanceWallet, MdCheck, MdDescription, MdPerson } from "react-icons/md";

export type PayrollFeatureId = "team" | "confirm" | "run" | "status";

export function PayrollFeaturePreview({ featureId }: { featureId: PayrollFeatureId }) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setStep(3);
      return;
    }
    setStep(0);
    const t1 = window.setTimeout(() => setStep(1), 220);
    const t2 = window.setTimeout(() => setStep(2), 620);
    const t3 = window.setTimeout(() => setStep(3), 1020);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [featureId]);

  return (
    <div className="gf-preview-stage" aria-hidden="true">
      <span className="gf-preview-label">UI preview · not interactive</span>

      {featureId === "team" && (
        <div className="gf-prev-team">
          {["Team member 1", "Team member 2", "Team member 3"].map((label, idx) => {
            const active = step >= idx + 1;
            return (
              <div key={label} className={`gf-prev-member${active ? " is-done" : ""}`}>
                <span>{label}</span>
                <span className="gf-prev-tick">
                  <MdCheck size={12} /> Details added
                </span>
              </div>
            );
          })}
        </div>
      )}

      {featureId === "confirm" && (
        <div className="gf-prev-phone">
          <div className="gf-prev-phone__msg">
            <strong>Confirm payout details</strong>
            <span>Tap to verify before payday</span>
          </div>
          <div className={`gf-prev-phone__btn${step >= 2 ? " is-confirmed" : ""}`}>
            {step >= 2 ? (
              <>
                <MdCheck size={14} /> Confirmed
              </>
            ) : (
              "Confirm"
            )}
          </div>
        </div>
      )}

      {featureId === "run" && (
        <div className="gf-prev-split">
          <div className="gf-prev-split__source">One payment</div>
          <svg viewBox="0 0 180 42" className="gf-prev-split__lines">
            <path d="M90,2 L90,18 L24,40" className={step >= 1 ? "is-drawn" : ""} />
            <path d="M90,2 L90,40" className={step >= 2 ? "is-drawn" : ""} />
            <path d="M90,2 L90,18 L156,40" className={step >= 3 ? "is-drawn" : ""} />
          </svg>
          <div className="gf-prev-split__targets">
            {["Member 1", "Member 2", "Member 3"].map((m, i) => (
              <span key={m} className={step >= i + 1 ? "is-done" : ""}>
                {m}
              </span>
            ))}
          </div>
        </div>
      )}

      {featureId === "status" && (
        <div className="gf-prev-tracker">
          {["Queued", "Sent", "Received"].map((stage, idx) => {
            const done = step >= idx + 1;
            return (
              <div key={stage} className={`gf-prev-tracker__step${done ? " is-done" : ""}`}>
                <i>{done ? <MdCheck size={11} /> : idx + 1}</i>
                <span>{stage}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function BusinessVerificationVisual() {
  const ref = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const hasPlayedRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  };

  const playSequence = () => {
    clearTimers();
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setStep(4);
      return;
    }
    setStep(0);
    timersRef.current.push(window.setTimeout(() => setStep(1), 200));
    timersRef.current.push(window.setTimeout(() => setStep(2), 550));
    timersRef.current.push(window.setTimeout(() => setStep(3), 900));
    timersRef.current.push(window.setTimeout(() => setStep(4), 1250));
  };

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setStep(4);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && !hasPlayedRef.current) {
            hasPlayedRef.current = true;
            playSequence();
            observer.disconnect();
          }
        }
      },
      { threshold: 0.35 },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      clearTimers();
    };
  }, []);

  const checks = [
    { icon: <MdDescription size={14} />, label: "Business documents" },
    { icon: <MdPerson size={14} />, label: "Owner identity" },
    { icon: <MdAccountBalanceWallet size={14} />, label: "Wallet" },
  ];

  return (
    <div
      ref={ref}
      className="gf-verify-card"
      role="button"
      tabIndex={0}
      aria-label="Business verification UI preview, not interactive. Hover or tap to replay the preview."
      onMouseEnter={playSequence}
      onClick={playSequence}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          playSequence();
        }
      }}
    >
      <div className="gf-verify-card__head">
        <strong>Company account</strong>
        <span className={`gf-verify-badge${step >= 4 ? " is-verified" : ""}`}>
          {step >= 4 ? (
            <>
              <MdCheck size={12} /> Verified
            </>
          ) : (
            "Checking…"
          )}
        </span>
      </div>
      <ul className="gf-verify-list">
        {checks.map((item, idx) => {
          const done = step >= idx + 1;
          return (
            <li key={item.label} className={done ? "is-done" : ""}>
              <span className="gf-verify-item-label">
                {item.icon} {item.label}
              </span>
              <span className="gf-verify-tick">
                <MdCheck size={13} />
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
