import { useEffect, useRef, useState, type CSSProperties } from "react";

const CELL = 22;
const ANGLE = -Math.PI / 4; // 45deg slant matching Staavlo logo bars
const COS = Math.cos(ANGLE);
const SIN = Math.sin(ANGLE);
const CONFETTI_COUNT = 12;
/** Logo cell fades after ~1.1s; user cells after ~1s. */
const LOGO_FADE = 0.9;
const USER_FADE = 1.0;
/** Pointer distance that makes the mark hop away. */
const EVADE_RADIUS = 44;
/** The mark stays inside the hero, below the fixed header. */
const TOP_SAFE = 112;
const EDGE_SAFE = 24;
/** Clear space around content. Smaller screens fall back to tighter margins. */
const MARGINS = [30, 20, 12];

type Spot = { x: number; y: number; col: number; row: number };
type Box = { left: number; right: number; top: number; bottom: number; margin: number };

const DEFAULT_KEEP_OUT =
  '.gf-hero__copy, .gf-hero__visual, .gf-hero__payment, .gf-hero__payout-pill, .gf-hero__card, .gf-partners-strip, button, a, img';

export function HeroGridTrail({
  reducedMotion,
  keepOutSelector,
  topSafe,
}: {
  reducedMotion: boolean;
  /** Content boxes the mark must never sit on. Defaults to the landing hero list. */
  keepOutSelector?: string;
  /** Smallest distance in px from the top of the container. Defaults to the hero header safe area. */
  topSafe?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [target, setTarget] = useState<Spot | null>(null);
  const [caughtAt, setCaughtAt] = useState<{ x: number; y: number } | null>(null);
  const hesitatingUntilRef = useRef(0);
  const lastJumpRef = useRef(0);
  const targetRef = useRef<Spot | null>(null);
  const logoTrailRef = useRef<Map<string, number>>(new Map());
  const pickSpotRef = useRef<(() => Spot | null) | null>(null);
  const respawnRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    targetRef.current = target;
  }, [target]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const hero = canvas?.parentElement;
    if (!canvas || !hero) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const userCells = new Map<string, number>();
    const logoCells = logoTrailRef.current;
    const timers = new Set<number>();
    let rafId = 0;
    let lastTime = performance.now();
    let prevPos: { x: number; y: number } | null = null;
    let width = 0;
    let height = 0;

    const later = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
    };

    const toCell = (px: number, py: number): [number, number] => {
      const cx = px - width / 2;
      const cy = py - height / 2;
      const u = cx * COS - cy * SIN;
      const v = cx * SIN + cy * COS;
      return [Math.floor(u / CELL), Math.floor(v / CELL)];
    };

    const cellCenter = (col: number, row: number): [number, number] => {
      const u = (col + 0.5) * CELL;
      const v = (row + 0.5) * CELL;
      const cx = u * COS + v * SIN;
      const cy = -u * SIN + v * COS;
      return [width / 2 + cx, height / 2 + cy];
    };

    /** Content the mark must never sit on or behind (hero copy, photo, pill, buttons). */
    const keepOutBoxes = (margin: number): Box[] => {
      const rect = hero.getBoundingClientRect();
      const selectors = keepOutSelector ?? DEFAULT_KEEP_OUT;
      return Array.from(hero.querySelectorAll<HTMLElement>(selectors))
        .filter((el) => !el.closest(".gf-catch-logo, .gf-catch-confetti"))
        .map((el) => {
          const r = el.getBoundingClientRect();
          return {
            left: r.left - rect.left,
            right: r.right - rect.left,
            top: r.top - rect.top,
            bottom: r.bottom - rect.top,
            margin,
          };
        });
    };

    const hitsBox = (x: number, y: number, boxes: Box[]) =>
      boxes.some(
        (b) =>
          x >= b.left - b.margin &&
          x <= b.right + b.margin &&
          y >= b.top - b.margin &&
          y <= b.bottom + b.margin,
      );

    const minTop = topSafe ?? TOP_SAFE;

    const inSafeArea = (x: number, y: number) =>
      x >= EDGE_SAFE && x <= width - EDGE_SAFE && y >= minTop && y <= height - EDGE_SAFE;

    const topSafePx = () => {
      const rect = hero.getBoundingClientRect();
      const header = document.querySelector<HTMLElement>(".gf-header");
      if (!header) return minTop;
      const headerBottom = header.getBoundingClientRect().bottom - rect.top;
      return Math.max(minTop, headerBottom + 14);
    };

    const pickOpenSpot = (): Spot | null => {
      const rect = hero.getBoundingClientRect();
      if (rect.width < 240 || rect.height < 240) return null;
      const minY = topSafePx() + CELL;
      const maxY = height - EDGE_SAFE - CELL;
      if (maxY <= minY) return null;
      for (const margin of MARGINS) {
        const boxes = keepOutBoxes(margin);
        for (let attempt = 0; attempt < 70; attempt++) {
          const rx = EDGE_SAFE + CELL + Math.random() * Math.max(40, width - (EDGE_SAFE + CELL) * 2);
          const ry = minY + Math.random() * (maxY - minY);
          const [col, row] = toCell(rx, ry);
          const [x, y] = cellCenter(col, row);
          if (!inSafeArea(x, y)) continue;
          if ((userCells.get(`${col},${row}`) ?? 0) > 0.15) continue;
          if (hitsBox(x, y, boxes)) continue;
          return { x, y, col, row };
        }
      }
      return null;
    };
    pickSpotRef.current = pickOpenSpot;

    const addLogoTrail = (fromCol: number, fromRow: number, toCol: number, toRow: number) => {
      const steps = Math.max(1, Math.ceil(Math.hypot(toCol - fromCol, toRow - fromRow)));
      for (let s = 0; s <= steps; s++) {
        const c = Math.round(fromCol + ((toCol - fromCol) * s) / steps);
        const r = Math.round(fromRow + ((toRow - fromRow) * s) / steps);
        logoCells.set(`${c},${r}`, 1);
      }
      if (!rafId) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(loop);
      }
    };

    const litAt = (col: number, row: number) => (userCells.get(`${col},${row}`) ?? 0) > 0.15;

    /**
     * The mark is boxed in when the user has drawn a ring of trail cells around it:
     * most of the 8 touching cells, or enough of the ring two cells away.
     */
    const isBoxedIn = (col: number, row: number): boolean => {
      let inner = 0;
      let outer = 0;
      for (let dc = -2; dc <= 2; dc++) {
        for (let dr = -2; dr <= 2; dr++) {
          const ring = Math.max(Math.abs(dc), Math.abs(dr));
          if (ring === 0 || !litAt(col + dc, row + dr)) continue;
          if (ring === 1) inner++;
          else outer++;
        }
      }
      return inner >= 5 || inner + outer >= 12;
    };

    const resize = () => {
      const rect = hero.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(0);
      // Keep the mark inside the hero and off the content after a resize.
      const curr = targetRef.current;
      if (curr) {
        const [x, y] = cellCenter(curr.col, curr.row);
        const safeBoxes = keepOutBoxes(MARGINS[0]);
        const revalidated: Spot | null =
          inSafeArea(x, y) && !hitsBox(x, y, safeBoxes)
            ? { x, y, col: curr.col, row: curr.row }
            : pickOpenSpot();
        if (!revalidated) setTarget(null);
        else if (
          revalidated.x !== curr.x ||
          revalidated.y !== curr.y ||
          revalidated.col !== curr.col ||
          revalidated.row !== curr.row
        ) {
          setTarget(revalidated);
        }
      }
    };

    const maybeEvade = (x: number, y: number) => {
      const curr = targetRef.current;
      if (reducedMotion || !curr) return;
      const now = performance.now();
      if (now < hesitatingUntilRef.current) return;
      if (now - lastJumpRef.current < 160) return;
      // Boxed in by the user's trail -> it cannot escape, so the user can catch it.
      if (isBoxedIn(curr.col, curr.row)) return;
      const dist = Math.hypot(x - curr.x, y - curr.y);
      if (dist < EVADE_RADIUS) {
        if (Math.random() < 0.18) {
          hesitatingUntilRef.current = now + 1050;
          return;
        }
        lastJumpRef.current = now;
        const next = pickOpenSpot();
        if (next) {
          addLogoTrail(curr.col, curr.row, next.col, next.row);
          setTarget(next);
        }
      }
    };

    const addTrail = (x: number, y: number) => {
      if (reducedMotion) return;
      maybeEvade(x, y);
      if (prevPos) {
        const dx = x - prevPos.x;
        const dy = y - prevPos.y;
        const dist = Math.hypot(dx, dy);
        const steps = Math.max(1, Math.ceil(dist / 8));
        for (let s = 1; s <= steps; s++) {
          const sx = prevPos.x + (dx * s) / steps;
          const sy = prevPos.y + (dy * s) / steps;
          const [col, row] = toCell(sx, sy);
          userCells.set(`${col},${row}`, 1);
        }
      } else {
        const [col, row] = toCell(x, y);
        userCells.set(`${col},${row}`, 1);
      }
      prevPos = { x, y };
      if (!rafId) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(loop);
      }
    };

    const draw = (dt: number) => {
      ctx.clearRect(0, 0, width, height);

      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.rotate(-ANGLE);

      const diag = Math.hypot(width, height) / 2 + CELL * 2;
      const start = Math.floor(-diag / CELL) * CELL;
      const end = Math.ceil(diag / CELL) * CELL;

      // Mark trail cells: mint/teal #33cf96 (different colour from the user's trail).
      if (logoCells.size > 0) {
        for (const [key, alpha] of logoCells) {
          const next = alpha - dt * LOGO_FADE;
          if (next <= 0.01) {
            logoCells.delete(key);
            continue;
          }
          logoCells.set(key, next);
          const [cStr, rStr] = key.split(",");
          const col = Number(cStr);
          const row = Number(rStr);
          ctx.fillStyle = `rgba(51, 207, 150, ${(next * 0.3).toFixed(3)})`;
          ctx.fillRect(col * CELL, row * CELL, CELL, CELL);
          ctx.strokeStyle = `rgba(51, 207, 150, ${(next * 0.62).toFixed(3)})`;
          ctx.lineWidth = 1;
          ctx.strokeRect(col * CELL + 0.5, row * CELL + 0.5, CELL - 1, CELL - 1);
        }
      }

      // User trail cells: lime #d3f770. Draw the user trail on top so a box stays visible.
      if (userCells.size > 0) {
        for (const [key, alpha] of userCells) {
          const next = alpha - dt * USER_FADE;
          if (next <= 0.01) {
            userCells.delete(key);
            continue;
          }
          userCells.set(key, next);
          const [cStr, rStr] = key.split(",");
          const col = Number(cStr);
          const row = Number(rStr);
          ctx.fillStyle = `rgba(211, 247, 112, ${(next * 0.24).toFixed(3)})`;
          ctx.fillRect(col * CELL, row * CELL, CELL, CELL);
          ctx.strokeStyle = `rgba(211, 247, 112, ${(next * 0.5).toFixed(3)})`;
          ctx.lineWidth = 1;
          ctx.strokeRect(col * CELL + 0.5, row * CELL + 0.5, CELL - 1, CELL - 1);
        }
      }

      ctx.strokeStyle = "rgba(255, 255, 255, 0.045)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = start; x <= end; x += CELL) {
        ctx.moveTo(x, start);
        ctx.lineTo(x, end);
      }
      for (let y = start; y <= end; y += CELL) {
        ctx.moveTo(start, y);
        ctx.lineTo(end, y);
      }
      ctx.stroke();
      ctx.restore();
    };

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      draw(dt);
      if (userCells.size > 0 || logoCells.size > 0) {
        rafId = requestAnimationFrame(loop);
      } else {
        rafId = 0;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = hero.getBoundingClientRect();
      addTrail(e.clientX - rect.left, e.clientY - rect.top);
    };
    const onPointerLeave = () => {
      prevPos = null;
    };
    const onTouchMove = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!touch) return;
      const rect = hero.getBoundingClientRect();
      addTrail(touch.clientX - rect.left, touch.clientY - rect.top);
    };
    const onTouchEnd = () => {
      prevPos = null;
    };

    resize();
    if (!reducedMotion) {
      setTarget(pickOpenSpot());
    } else {
      setTarget(null);
    }

    respawnRef.current = () => {
      if (reducedMotion) return;
      const spot = pickOpenSpot();
      if (spot) setTarget(spot);
      else later(() => respawnRef.current?.(), 900);
    };

    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(hero);

    hero.addEventListener("pointermove", onPointerMove, { passive: true });
    hero.addEventListener("pointerleave", onPointerLeave, { passive: true });
    hero.addEventListener("touchmove", onTouchMove, { passive: true });
    hero.addEventListener("touchend", onTouchEnd, { passive: true });

    return () => {
      ro?.disconnect();
      hero.removeEventListener("pointermove", onPointerMove);
      hero.removeEventListener("pointerleave", onPointerLeave);
      hero.removeEventListener("touchmove", onTouchMove);
      hero.removeEventListener("touchend", onTouchEnd);
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
      respawnRef.current = null;
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [reducedMotion, keepOutSelector, topSafe]);

  const handleCatch = () => {
    if (reducedMotion || !target) return;
    const spot = target;
    setTarget(null);
    setCaughtAt(spot);

    const hero = canvasRef.current?.parentElement;
    hero?.classList.add("is-caught-glow");
    window.setTimeout(() => hero?.classList.remove("is-caught-glow"), 2000);
    window.setTimeout(() => setCaughtAt(null), 1000);
    window.setTimeout(() => respawnRef.current?.(), 3200);
  };

  return (
    <>
      <canvas ref={canvasRef} className="gf-hero__grid-canvas" aria-hidden="true" />
      {!reducedMotion && target && (
        <button
          type="button"
          className="gf-catch-logo"
          style={{ left: `${target.x}px`, top: `${target.y}px` }}
          onClick={handleCatch}
          aria-label="Catch the Staavlo mark"
          title="Catch the Staavlo mark"
        >
          <img src="/staavlo-mark-light.svg" alt="" draggable={false} />
        </button>
      )}
      {!reducedMotion && caughtAt && (
        <span
          className="gf-catch-confetti"
          style={{ left: `${caughtAt.x}px`, top: `${caughtAt.y}px` }}
          aria-hidden="true"
        >
          {Array.from({ length: CONFETTI_COUNT }).map((_, i) => (
            <i key={i} style={{ "--i": i } as CSSProperties} />
          ))}
        </span>
      )}
    </>
  );
}
