import { useEffect, type RefObject } from "react";

/** Updates hero grid cursor-follow glow and subtle cutout parallax on fine pointers only. */
export function useHeroGridLight(rootRef: RefObject<HTMLElement | null>, reducedMotion: boolean) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const hero = root.querySelector<HTMLElement>(".gf-hero");
    if (!hero) return;

    hero.style.setProperty("--gf-hero-glow-x", "50%");
    hero.style.setProperty("--gf-hero-glow-y", "42%");
    hero.style.setProperty("--gf-hero-shift-x", "0px");
    hero.style.setProperty("--gf-hero-shift-y", "0px");

    const finePointer =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: fine)").matches;
    if (reducedMotion || !finePointer) return;

    let frame = 0;
    let lastX = 0;
    let lastY = 0;
    const update = () => {
      frame = 0;
      const rect = hero.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const rx = (lastX - rect.left) / rect.width;
      const ry = (lastY - rect.top) / rect.height;
      hero.style.setProperty("--gf-hero-glow-x", `${(rx * 100).toFixed(2)}%`);
      hero.style.setProperty("--gf-hero-glow-y", `${(ry * 100).toFixed(2)}%`);
      hero.style.setProperty("--gf-hero-shift-x", `${((rx - 0.5) * 8).toFixed(2)}px`);
      hero.style.setProperty("--gf-hero-shift-y", `${((ry - 0.5) * 6).toFixed(2)}px`);
    };

    const onMove = (event: PointerEvent) => {
      lastX = event.clientX;
      lastY = event.clientY;
      if (!frame) frame = requestAnimationFrame(update);
    };

    hero.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      hero.removeEventListener("pointermove", onMove);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [rootRef, reducedMotion]);
}
