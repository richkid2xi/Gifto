import { useEffect, type RefObject } from "react";

/** Adds faint cursor-following light (--gf-card-x / --gf-card-y) to cards on fine pointers. */
export function useCardLight(rootRef: RefObject<HTMLElement | null>, reducedMotion: boolean) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || reducedMotion) return;
    const finePointer =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: fine)").matches;
    if (!finePointer) return;

    const selector =
      ".gf-path, .gf-use, .gf-care__card, .gf-looked-after__card, .gf-country, .gf-trust-card";
    const onMove = (event: PointerEvent) => {
      const card = (event.target as HTMLElement | null)?.closest<HTMLElement>(selector);
      if (!card) return;
      const rect = card.getBoundingClientRect();
      card.style.setProperty("--gf-card-x", `${(event.clientX - rect.left).toFixed(1)}px`);
      card.style.setProperty("--gf-card-y", `${(event.clientY - rect.top).toFixed(1)}px`);
    };

    root.addEventListener("pointermove", onMove, { passive: true });
    return () => root.removeEventListener("pointermove", onMove);
  }, [rootRef, reducedMotion]);
}
