import { useEffect, useState } from "react";
import { MdArrowBack } from "react-icons/md";
import { StaavloLogo, ThemeButton, Button } from "../components/AppShared";
import { blogPosts } from "../generated/blogIndex";
import { marked } from "marked";
import "./landing.css";

export default function BlogPostPage({
  slug,
  go,
  dark,
  setDark,
}: {
  slug: string;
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
  const post = blogPosts.find((p) => p.slug === slug);
  if (!post) {
    return (
      <main className={`site ${dark ? "dark" : ""}`}>
        <p>Post not found.</p>
      </main>
    );
  }
  const html = marked.parse(post.content) as string;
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
      <article className="gf-blog-post container">
        <span className="gf-blog__category">{post.category}</span>
        <h1 className="gf-blog-post__title">{post.title}</h1>
        <div className="gf-blog__meta">
          <span>{post.readTime} min read</span>
          <span>{post.date}</span>
        </div>
        <div
          className="gf-blog-post__content"
          dangerouslySetInnerHTML={{ __html: html }}
        />
        <button type="button" className="gf-blog-post__back" onClick={() => go("/blog")}>
          <MdArrowBack size={20} /> Back
        </button>
      </article>
    </main>
  );
}