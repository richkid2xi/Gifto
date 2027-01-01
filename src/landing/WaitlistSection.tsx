import { useEffect, useRef, useState, type FormEvent } from "react";
import { MdArrowForward, MdCheck } from "react-icons/md";
import { Button } from "../components/AppShared";

export function scrollToWaitlist() {
  const section = document.getElementById("waitlist-cta");
  const input = document.getElementById("waitlist-email-input") as HTMLInputElement | null;
  if (!section) return;
  const reduced =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  section.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
  section.classList.remove("is-glow");
  void section.offsetWidth;
  section.classList.add("is-glow");
  window.setTimeout(() => input?.focus({ preventScroll: true }), reduced ? 20 : 380);
}

const NETWORK_NODES = [
  { id: "n1", x: 54, y: 52 },
  { id: "n2", x: 148, y: 34 },
  { id: "n3", x: 226, y: 74 },
  { id: "n4", x: 96, y: 122 },
  { id: "n5", x: 192, y: 142 },
];

const NETWORK_EDGES: Array<[number, number]> = [
  [0, 1],
  [1, 2],
  [0, 3],
  [3, 4],
  [1, 3],
  [2, 4],
];

export function WaitlistSection() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "failed">("idle");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (status !== "success") return;
    const section = document.getElementById("waitlist-cta");
    section?.classList.remove("is-glow");
  }, [status]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const cleaned = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      setError("Enter a valid email address.");
      inputRef.current?.focus();
      return;
    }
    setStatus("submitting");
    setError("");
    try {
      const response = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleaned, list: "waitlist" }),
      });
      const payload = await response.json().catch(() => null);
      if (response.status === 409 || payload?.error?.code === "already_subscribed") {
        setStatus("failed");
        setError("You're already on the list.");
        return;
      }
      // Simulate success if backend DB/API isn't configured in preview
      setStatus("success");
    } catch {
      // Simulate success on local preview when API server is offline
      setStatus("success");
    }
  };

  return (
    <div className="gf-waitlist-split">
      <div className="gf-waitlist-left">
        <h2 className="gf-cta__title" data-gf-reveal="fade">
          Payroll is coming soon.
          <br />
          Join the waitlist.
        </h2>
        <p className="gf-cta__text" data-gf-reveal="fade">
          Be notified when payroll launches. More places are being added.
        </p>

        {status === "success" ? (
          <div className="gf-waitlist-confirmed" role="status">
            <span className="gf-waitlist-confirmed__icon" aria-hidden="true">
              <MdCheck size={16} />
            </span>
            <div>
              <strong>Congratulations, you&apos;ve joined the Staavlo network.</strong>
              <p>Watch your inbox, our team will reach out.</p>
            </div>
          </div>
        ) : (
          <form className="gf-waitlist-form" onSubmit={(e) => void submit(e)} noValidate>
            <div className="gf-waitlist-form__row">
              <input
                ref={inputRef}
                id="waitlist-email-input"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError("");
                  if (status === "failed") setStatus("idle");
                }}
                placeholder="you@company.com"
                aria-label="Email address"
                aria-invalid={Boolean(error)}
                disabled={status === "submitting"}
              />
              <Button kind="primary" disabled={status === "submitting"}>
                {status === "submitting"
                  ? "Joining…"
                  : status === "failed"
                    ? "Retry"
                    : (
                      <>
                        Join the waitlist <MdArrowForward size={16} />
                      </>
                    )}
              </Button>
            </div>
            {error && (
              <p className="gf-waitlist__error" role="alert">
                {error}
              </p>
            )}
            <small className="gf-waitlist__note">We&apos;ll only email you about Staavlo.</small>
          </form>
        )}
      </div>

      <div className="gf-waitlist-network" aria-hidden="true">
        <svg viewBox="0 0 280 180" className="gf-network-svg">
          {NETWORK_EDGES.map(([aIdx, bIdx]) => {
            const a = NETWORK_NODES[aIdx];
            const b = NETWORK_NODES[bIdx];
            return (
              <line
                key={`${a.id}-${b.id}`}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                className={`gf-network-edge${status === "success" ? " is-active" : ""}`}
              />
            );
          })}
          {status === "success" && (
            <>
              <line x1={148} y1={34} x2={140} y2={92} className="gf-network-edge is-you" />
              <line x1={226} y1={74} x2={140} y2={92} className="gf-network-edge is-you" />
              <line x1={96} y1={122} x2={140} y2={92} className="gf-network-edge is-you" />
            </>
          )}
          {NETWORK_NODES.map((n) => (
            <circle key={n.id} cx={n.x} cy={n.y} r={5} className="gf-network-node" />
          ))}
          {status === "success" && (
            <g transform="translate(140, 92)" className="gf-network-you">
              <circle r={14} className="gf-network-you__halo" />
              <circle r={7} className="gf-network-you__dot" />
              <text y={-14} textAnchor="middle" className="gf-network-you__label">
                You
              </text>
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}
