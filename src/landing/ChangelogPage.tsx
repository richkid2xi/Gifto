import { useEffect, useState } from "react";
import { StaavloLogo, ThemeButton, Button } from "../components/AppShared";
import { changelogEntries } from "./changelogData";
import "./landing.css";

export default function ChangelogPage({
  go,
  dark,
  setDark,
}: {
  go: (to: string) => void;
  dark: boolean;
  setDark: (v: boolean) => void;
}) {
  const [scrolled, setScrolled] = useState(false);
  const [email, setEmail] = useState("");

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = email.trim();
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(value)) {
      setError("Enter a valid email address.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: value, list: "changelog" }),
      });
      if (!response.ok) {
        setError("Could not subscribe. Try again.");
        return;
      }
      setSuccess(true);
    } catch {
      setError("Could not subscribe. Try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className={`site ${dark ? "dark" : ""}`}>
      <header className={`gf-header gf-header--blog ${scrolled ? "gf-header--scrolled" : ""}`}>
        <div className="container gf-header__inner">
          <StaavloLogo onClick={() => go("/")} dark={dark} />
          <div className="gf-header__actions">
            <ThemeButton dark={dark} setDark={setDark} />
          </div>
        </div>
      </header>

      <section className="gf-changelog container">
        <h1 className="gf-changelog__title">Changelog</h1>
        <p className="gf-changelog__subtitle">New features and fixes, shipped over time.</p>

        <div className="gf-changelog__layout">
          <div className="gf-changelog__feed">
            {changelogEntries.map((entry) => (
              <article key={entry.version} className="gf-changelog__entry">
                <div className="gf-changelog__meta">
                  <span className="gf-changelog__date">{entry.date}</span>
                  <span className="gf-changelog__version">{entry.version}</span>
                </div>
                <div className="gf-changelog__content">
                  <h2 className="gf-changelog__entry-title">{entry.title}</h2>
                  <p className="gf-changelog__entry-notes">{entry.notes}</p>
                  {entry.items && (
                    <ul className="gf-changelog__items">
                      {entry.items.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </article>
            ))}
          </div>

          <aside className="gf-changelog__sidebar">
            <div className="gf-changelog__subscribe">
              <h3>Get releases by email</h3>
              <p>One short email when something ships. Unsubscribe anytime.</p>
              <form onSubmit={submit} className="gf-changelog__form">
                <input
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  disabled={loading || success}
                  required
                />
                {error && <p className="gf-waitlist__error">{error}</p>}
                {success && <p className="gf-waitlist__success">Subscribed.</p>}
                {!success && (
                  <Button kind="mint" disabled={loading}>
                    {loading ? "Subscribing…" : "Subscribe"}
                  </Button>
                )}
              </form>
            </div>
          </aside>
        </div>
      </section>
    </main>
  );
}