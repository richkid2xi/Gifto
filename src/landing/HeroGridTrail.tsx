import { useEffect, useRef, useState } from "react";

const CELL = 22;
const ANGLE = -Math.PI / 4; // 45deg slant matching Staavlo logo bars
const COS = Math.cos(ANGLE);
const SIN = Math.sin(ANGLE);
const CONFETTI_COUNT = 12;

export function HeroGridTrail({ reducedMotion }: { reducedMotion: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [target, setTarget] = useState<{ x: number; y: number; col: number; row: number } | null>(
    null,
  );
  const [caughtAt, setCaughtAt] = useState<{ x: number; y: number } | null>(null);
  const hesitatingUntilRef = useRef(0);
  const lastJumpRef = useRef(0);
  const targetRef = useRef<{ x: number; y: number; col: number; row: number } | null>(null);
  const logoTrailRef = useRef<Map<string, number>>(new Map());
  const pickSpotRef = useRef<(() => { x: number; y: number; col: number; row: number } | null) | null>(
    null,
  );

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
    let rafId = 0;
    let lastTime = performance.now();
    let prevPos: { x: number; y: number } | null = null;
    let width = 0;
    let height = 0;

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
      // Inverse rotation (COS, SIN for +ANGLE = -ANGLE)
      const cx = u * COS + v * SIN;
      const cy = -u * SIN + v * COS;
      return [width / 2 + cx, height / 2 + cy];
    };

    const pickOpenSpot = (): { x: number; y: number; col: number; row: number } | null => {
      const rect = hero.getBoundingClientRect();
      if (rect.width < 120 || rect.height < 120) return null;
      const blocked = Array.from(
        hero.querySelectorAll<HTMLElement>(
          ".gf-hero__copy, .gf-hero__visual, .gf-partners-strip, button, a",
        ),
      ).map((el) => {
        const r = el.getBoundingClientRect();
        return {
          left: r.left - rect.left - 28,
          right: r.right - rect.left + 28,
          top: r.top - rect.top - 28,
          bottom: r.bottom - rect.top + 28,
        };
      });

      for (let attempt = 0; attempt < 40; attempt++) {
        const rx = 44 + Math.random() * Math.max(40, rect.width - 88);
        const ry = 80 + Math.random() * Math.max(40, rect.height - 124);
        const [col, row] = toCell(rx, ry);
        const [x, y] = cellCenter(col, row);
        if (x < 24 || x > rect.width - 24 || y < 68 || y > rect.height - 24) continue;
        if ((userCells.get(`${col},${row}`) ?? 0) > 0.15) continue;
        const hitsContent = blocked.some(
          (b) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom,
        );
        if (!hitsContent) return { x, y, col, row };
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

    const isBoxedIn = (col: number, row: number): boolean => {
      let litNeighbors = 0;
      for (let dc = -1; dc <= 1; dc++) {
        for (let dr = -1; dr <= 1; dr++) {
          if (dc === 0 && dr === 0) continue;
          if ((userCells.get(`${col + dc},${row + dr}`) ?? 0) > 0.15) {
            litNeighbors++;
          }
        }
      }
      return litNeighbors >= 5;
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
    };

    const maybeEvade = (x: number, y: number) => {
      const curr = targetRef.current;
      if (reducedMotion || !curr) return;
      const now = performance.now();
      if (now < hesitatingUntilRef.current) return;
      if (now - lastJumpRef.current < 180) return;
      // Boxed in by the user's trail -> cannot escape!
      if (isBoxedIn(curr.col, curr.row)) return;
      const dist = Math.hypot(x - curr.x, y - curr.y);
      if (dist < 68) {
        if (Math.random() < 0.2) {
          hesitatingUntilRef.current = now + 1150;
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

      // Logo trail cells (mint/teal #33cf96)
      if (logoCells.size > 0) {
        for (const [key, alpha] of logoCells) {
          const next = alpha - dt * 1.4;
          if (next <= 0.01) {
            logoCells.delete(key);
            continue;
          }
          logoCells.set(key, next);
          const [cStr, rStr] = key.split(",");
          const col = Number(cStr);
          const row = Number(rStr);
          ctx.fillStyle = `rgba(51, 207, 150, ${(next * 0.24).toFixed(3)})`;
          ctx.fillRect(col * CELL, row * CELL, CELL, CELL);
          ctx.strokeStyle = `rgba(51, 207, 150, ${(next * 0.5).toFixed(3)})`;
          ctx.lineWidth = 1;
          ctx.strokeRect(col * CELL + 0.5, row * CELL + 0.5, CELL - 1, CELL - 1);
        }
      }

      // User cursor/finger trail cells (lime #d3f770)
      if (userCells.size > 0) {
        for (const [key, alpha] of userCells) {
          const next = alpha - dt * 1.25;
          if (next <= 0.01) {
            userCells.delete(key);
            continue;
          }
          userCells.set(key, next);
          const [cStr, rStr] = key.split(",");
          const col = Number(cStr);
          const row = Number(rStr);
          ctx.fillStyle = `rgba(211, 247, 112, ${(next * 0.22).toFixed(3)})`;
          ctx.fillRect(col * CELL, row * CELL, CELL, CELL);
          ctx.strokeStyle = `rgba(211, 247, 112, ${(next * 0.45).toFixed(3)})`;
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
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [reducedMotion]);

  const handleCatch = () => {
    if (reducedMotion || !target) return;
    const spot = target;
    setTarget(null);
    setCaughtAt(spot);

    const hero = canvasRef.current?.parentElement;
    hero?.classList.add("is-caught-glow");
    window.setTimeout(() => {
      hero?.classList.remove("is-caught-glow");
    }, 2000);
    window.setTimeout(() => {
      setCaughtAt(null);
    }, 1000);
    window.setTimeout(() => {
      const next = pickSpotRef.current?.();
      if (next) setTarget(next);
    }, 3500);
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
          aria-label="Staavlo mark"
        >
          <img src="/staavlo-mark-light.svg" alt="" />
        </button>
      )}
      {!reducedMotion && caughtAt && (
        <span
          className="gf-catch-confetti"
          style={{ left: `${caughtAt.x}px`, top: `${caughtAt.y}px` }}
          aria-hidden="true"
        >
          {Array.from({ length: CONFETTI_COUNT }).map((_, i) => (
            <i key={i} style={{ "--i": i } as React.CSSProperties} />
          ))}
        </span>
      )}
    </>
  );
}
