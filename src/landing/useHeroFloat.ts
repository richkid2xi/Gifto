import { useEffect, type RefObject } from "react";

/**
 * Makes the hero image react to the mouse: a small 3D tilt plus a short
 * translate toward the pointer, so the image feels like it is floating.
 * Sets CSS vars on the hero element that the hero visual transform reads.
 */
export function useHeroFloat(rootRef: RefObject<HTMLElement | null>, reducedMotion: boolean) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const hero = root.querySelector<HTMLElement>(".gf-hero");
    if (!hero) return;

    const reset = () => {
      hero.style.setProperty("--gf-float-rx", "0deg");
      hero.style.setProperty("--gf-float-ry", "0deg");
      hero.style.setProperty("--gf-float-tx", "0px");
      hero.style.setProperty("--gf-float-ty", "0px");
    };
    reset();

    const finePointer =
      typeof window.matchMedia === "function" && window.matchMedia("(pointer: fine)").matches;
    if (reducedMotion || !finePointer) return;

    let frame = 0;
    let lastX = 0;
    let lastY = 0;
    const clamp = (value: number) => Math.max(-0.5, Math.min(0.5, value));

    const update = () => {
      frame = 0;
      const rect = hero.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const rx = clamp((lastX - rect.left) / rect.width - 0.5);
      const ry = clamp((lastY - rect.top) / rect.height - 0.5);
      hero.style.setProperty("--gf-float-rx", `${(-ry * 2.5).toFixed(2)}deg`);
      hero.style.setProperty("--gf-float-ry", `${(rx * 3.5).toFixed(2)}deg`);
      hero.style.setProperty("--gf-float-tx", `${(-rx * 4).toFixed(2)}px`);
      hero.style.setProperty("--gf-float-ty", `${(-ry * 3).toFixed(2)}px`);
    };

    const onMove = (event: PointerEvent) => {
      lastX = event.clientX;
      lastY = event.clientY;
      if (!frame) frame = requestAnimationFrame(update);
    };

    hero.addEventListener("pointermove", onMove, { passive: true });
    hero.addEventListener("pointerleave", reset);
    return () => {
      hero.removeEventListener("pointermove", onMove);
      hero.removeEventListener("pointerleave", reset);
      if (frame) cancelAnimationFrame(frame);
      reset();
    };
  }, [rootRef, reducedMotion]);
}
