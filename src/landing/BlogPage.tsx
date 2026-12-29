import { useEffect, useState } from "react";
import { StaavloLogo, ThemeButton } from "../components/AppShared";
import { blogPosts } from "../generated/blogIndex";
import "./landing.css";

export default function BlogPage({
  go,
  dark,
  setDark,
}: {
  go: (to: string) => void;
  dark: boolean;
  setDark: (v: boolean) => void;
}) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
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
      <section className="gf-blog container">
        <h1 className="gf-blog__title">Blog</h1>
        <p className="gf-blog__subtitle">Articles and updates.</p>
        <div className="gf-blog__grid">
          {blogPosts.map((post) => (
            <article
              key={post.slug}
              className="gf-blog__card"
              onClick={() => go(`/blog/${post.slug}`)}
            >
              <div className="gf-blog__meta">
                <span>{post.date}</span>
                <span>·</span>
                <span>{post.readTime} min read</span>
              </div>
              <span className="gf-blog__category">{post.category}</span>
              <h2 className="gf-blog__card-title">{post.title}</h2>
              <p className="gf-blog__card-desc">{post.description}</p>
              <span className="gf-blog__read">Read the article →</span>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}