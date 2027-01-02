import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { feature } from "topojson-client";
import worldAtlas from "world-atlas/countries-110m.json";
import type { CoverageCountry } from "../lib/coverage";

// All African sovereign states & territories in world-atlas/countries-110m.json
const AFRICA_ISO = new Set([
  "012", "024", "072", "108", "120", "132", "140", "148", "174", "178",
  "180", "204", "226", "231", "232", "262", "266", "270", "288", "324",
  "384", "404", "426", "430", "434", "450", "454", "466", "478", "480",
  "504", "508", "516", "562", "566", "624", "646", "678", "686", "694",
  "706", "710", "716", "728", "729", "732", "748", "768", "788", "800",
  "818", "834", "854", "894",
]);

function projectAfrica(lon: number, lat: number): [number, number] {
  const x = ((lon - -20) / (54 - -20)) * 410 + 25;
  const y = ((38 - lat) / (38 - -36)) * 410 + 25;
  return [x, y];
}

function ringToPath(ring: number[][]): string {
  return (
    ring
      .map(([lon, lat], idx) => {
        const [x, y] = projectAfrica(lon, lat);
        return `${idx === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ") + " Z"
  );
}

function geometryToPath(geometry: { type: string; coordinates: unknown }): string {
  if (geometry.type === "Polygon") {
    return (geometry.coordinates as number[][][]).map(ringToPath).join(" ");
  }
  if (geometry.type === "MultiPolygon") {
    return (geometry.coordinates as number[][][][])
      .flatMap((poly) => poly.map(ringToPath))
      .join(" ");
  }
  return "";
}

type CountryShape = {
  iso: string;
  name: string;
  d: string;
};

export function CoverageMap({
  countries,
  selectedId,
  onSelect,
}: {
  countries: CoverageCountry[];
  selectedId: string | null;
  onSelect: (country: CoverageCountry) => void;
}) {
  const [hoveredIso, setHoveredIso] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const canvasRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ id: number; x: number; y: number; panX: number; panY: number } | null>(null);

  const shapes = useMemo<CountryShape[]>(() => {
    const topo = worldAtlas as unknown as Parameters<typeof feature>[0] & {
      objects: { countries: Parameters<typeof feature>[1] };
    };
    const fc = feature(topo, topo.objects.countries) as unknown as {
      features: Array<{
        id?: string | number;
        properties?: { name?: string };
        geometry: { type: string; coordinates: unknown };
      }>;
    };
    return fc.features
      .filter((f) => f.id != null && AFRICA_ISO.has(String(f.id).padStart(3, "0")))
      .map((f) => ({
        iso: String(f.id).padStart(3, "0"),
        name: f.properties?.name || "Unknown",
        d: geometryToPath(f.geometry),
      }))
      .filter((s) => Boolean(s.d));
  }, []);

  const corridorByIso = useMemo(
    () => new Map(countries.map((c) => [c.isoNumeric, c])),
    [countries],
  );

  const pins = useMemo(
    () =>
      countries.map((country) => {
        const [x, y] = projectAfrica(country.lon, country.lat);
        return { country, x, y };
      }),
    [countries],
  );

  // Prevent overlapping labels by enforcing minimum screen-space distance (scales with zoom)
  const visibleLabels = useMemo(() => {
    const minDist = 26 / zoom;
    const placed: Array<{ x: number; y: number }> = [];
    const show = new Set<string>();
    for (const p of pins) {
      const collides = placed.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < minDist);
      if (!collides || p.country.id === selectedId || p.country.isoNumeric === hoveredIso) {
        placed.push({ x: p.x, y: p.y });
        show.add(p.country.id);
      }
    }
    return show;
  }, [pins, zoom, selectedId, hoveredIso]);

  const links = useMemo(() => {
    const byId = new Map(pins.map((p) => [p.country.id, p]));
    const pairs: Array<[string, string]> = [
      ["sn", "gh"],
      ["gh", "ng"],
      ["ng", "cm"],
      ["cm", "ke"],
      ["ke", "tz"],
      ["ke", "za"],
      ["cd", "zm"],
    ];
    return pairs
      .map(([aId, bId], index) => {
        const a = byId.get(aId);
        const b = byId.get(bId);
        if (!a || !b) return null;
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2 - 14;
        return {
          id: `${aId}-${bId}`,
          d: `M${a.x.toFixed(1)},${a.y.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`,
          delay: `${(index * 0.45).toFixed(2)}s`,
        };
      })
      .filter((x): x is { id: string; d: string; delay: string } => Boolean(x));
  }, [pins]);

  const selectedCountry = countries.find((c) => c.id === selectedId) ?? null;
  const hoveredCorridor = hoveredIso ? corridorByIso.get(hoveredIso) ?? null : null;
  const hoveredShape = hoveredIso ? shapes.find((s) => s.iso === hoveredIso) ?? null : null;
  const activeCountry = hoveredCorridor || selectedCountry;

  const clampPan = (next: { x: number; y: number }, atZoom: number) => {
    const limit = Math.max(0, 230 - 460 / atZoom / 2);
    return {
      x: Math.max(-limit, Math.min(limit, next.x)),
      y: Math.max(-limit, Math.min(limit, next.y)),
    };
  };

  const canPan = zoom > 1;
  const vw = 460 / zoom;
  const vh = 460 / zoom;
  const vx = Math.max(0, Math.min(460 - vw, 230 - vw / 2 + pan.x));
  const vy = Math.max(0, Math.min(460 - vh, 230 - vh / 2 + pan.y));

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.id !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
  };

  const focusCountry = (country: CoverageCountry) => {
    if (zoom <= 1) return;
    const [sx, sy] = projectAfrica(country.lon, country.lat);
    setPan(clampPan({ x: sx - 230, y: sy - 230 }, zoom));
  };

  const activeIsLive = activeCountry?.status === "Live";

  return (
    <div className="gf-map-wrap">
      <div className="gf-map-stage">
        <div className="gf-map-toolbar">
          <span className="gf-map-hover-name" aria-live="polite">
            {hoveredShape
              ? hoveredShape.name
              : selectedCountry
                ? selectedCountry.name
                : `${countries.length} countries on the map`}
          </span>
          <div className="gf-map-zoom" role="group" aria-label="Map zoom controls">
            <button
              type="button"
              aria-label="Zoom out"
              title="Zoom out"
              disabled={zoom <= 1}
              onClick={() => {
                const next = Math.max(1, Number((zoom - 0.5).toFixed(2)));
                setZoom(next);
                setPan((current) => (next === 1 ? { x: 0, y: 0 } : clampPan(current, next)));
              }}
            >
              −
            </button>
            <button
              type="button"
              aria-label="Reset zoom"
              title="Reset map"
              disabled={zoom === 1}
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
            >
              Reset
            </button>
            <button
              type="button"
              aria-label="Zoom in"
              title="Zoom in"
              disabled={zoom >= 3}
              onClick={() => {
                const next = Math.min(3, Number((zoom + 0.5).toFixed(2)));
                setZoom(next);
                setPan((current) => clampPan(current, next));
                if (selectedCountry) {
                  const [sx, sy] = projectAfrica(selectedCountry.lon, selectedCountry.lat);
                  setPan(clampPan({ x: sx - 230, y: sy - 230 }, next));
                }
              }}
            >
              +
            </button>
          </div>
        </div>

        <div
          ref={canvasRef}
          className={`gf-map-canvas${canPan ? " is-pannable" : ""}${dragging ? " is-dragging" : ""}`}
          onPointerDown={(event) => {
            if (!canPan) return;
            if ((event.target as Element).closest(".gf-map-pin, button")) return;
            event.preventDefault();
            dragRef.current = {
              id: event.pointerId,
              x: event.clientX,
              y: event.clientY,
              panX: pan.x,
              panY: pan.y,
            };
            event.currentTarget.setPointerCapture(event.pointerId);
            setDragging(true);
          }}
          onPointerMove={(event) => {
            const drag = dragRef.current;
            if (!drag || drag.id !== event.pointerId) return;
            const rect = canvasRef.current?.getBoundingClientRect();
            const scale = rect && rect.width > 0 ? vw / rect.width : 1;
            setPan(
              clampPan(
                {
                  x: drag.panX - (event.clientX - drag.x) * scale,
                  y: drag.panY - (event.clientY - drag.y) * scale,
                },
                zoom,
              ),
            );
          }}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <svg
            viewBox={`${vx.toFixed(1)} ${vy.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}`}
            className="gf-map-svg"
            role="img"
            aria-label="Map of Africa showing African country borders and Staavlo payout corridors"
          >
            {shapes.map((shape) => {
              const corridor = corridorByIso.get(shape.iso);
              const isSelected = corridor?.id === selectedId || shape.iso === hoveredIso;
              return (
                <path
                  key={shape.iso}
                  d={shape.d}
                  className={`gf-map-country${corridor ? " is-corridor" : ""}${isSelected ? " is-highlighted" : ""}`}
                  onMouseEnter={() => setHoveredIso(shape.iso)}
                  onMouseLeave={() => setHoveredIso(null)}
                  onClick={() => {
                    setHoveredIso(shape.iso);
                    if (corridor) {
                      onSelect(corridor);
                      focusCountry(corridor);
                    }
                  }}
                >
                  <title>{shape.name}</title>
                </path>
              );
            })}

            {links.map((link) => (
              <g key={link.id} pointerEvents="none">
                <path d={link.d} className="gf-map-line" />
                <path d={link.d} className="gf-map-pulse" style={{ animationDelay: link.delay }} />
              </g>
            ))}

            {pins.map(({ country, x, y }) => {
              const isSelected = country.id === selectedId || country.isoNumeric === hoveredIso;
              const isLive = country.status === "Live";
              const showLabel = visibleLabels.has(country.id);
              return (
                <g
                  key={country.id}
                  transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)})`}
                  className={`gf-map-pin${isSelected ? " is-selected" : ""}`}
                  role="button"
                  tabIndex={0}
                  aria-label={`${country.name} (${isLive ? "Live now" : "Coming soon"})`}
                  onMouseEnter={() => setHoveredIso(country.isoNumeric)}
                  onMouseLeave={() => setHoveredIso(null)}
                  onFocus={() => setHoveredIso(country.isoNumeric)}
                  onBlur={() => setHoveredIso(null)}
                  onClick={() => onSelect(country)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelect(country);
                    }
                  }}
                >
                  <circle r={14 / zoom} fill="transparent" />
                  {isSelected && <circle r={8.5 / zoom} className="gf-map-ring" />}
                  <circle
                    r={(isSelected ? 4.6 : 3.2) / zoom}
                    className={isLive ? "gf-map-dot-live" : "gf-map-dot-soon"}
                  />
                  {showLabel && (
                    <text
                      y={-7 / zoom}
                      textAnchor="middle"
                      className="gf-map-label"
                      style={{ fontSize: `${(7.4 / zoom).toFixed(2)}px` }}
                    >
                      {country.shortCode}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        <div className="gf-map-legend" aria-label="Map legend">
          <span>
            <i className="gf-legend-dot is-live" aria-hidden="true" /> Live now
          </span>
          <span>
            <i className="gf-legend-dot is-soon" aria-hidden="true" /> Coming soon
          </span>
          <span>
            <i className="gf-legend-dot is-quiet" aria-hidden="true" /> Not covered yet
          </span>
        </div>
      </div>

      <aside className="gf-map-card" aria-live="polite">
        {activeCountry ? (
          <>
            <span className={`gf-coverage-badge ${activeIsLive ? "is-live" : "is-soon"}`}>
              {activeIsLive ? "Live now" : "Coming soon"}
            </span>
            <h3>{activeCountry.name}</h3>
            <p className="gf-map-card__note">
              {activeIsLive
                ? `Payouts to ${activeCountry.name} are live.`
                : `Payouts to ${activeCountry.name} are not open yet. The planned currency, payout methods and provider are shown below.`}
            </p>
            <dl className="gf-coverage-dl">
              <div>
                <dt>Planned currency</dt>
                <dd>{activeCountry.currency || <span className="gf-map-tbd">Planned</span>}</dd>
              </div>
              <div>
                <dt>Planned methods</dt>
                <dd>
                  {activeCountry.payoutMethods.length ? (
                    activeCountry.payoutMethods.join(", ")
                  ) : (
                    <span className="gf-map-tbd">Planned</span>
                  )}
                </dd>
              </div>
              <div>
                <dt>Planned provider</dt>
                <dd>{activeCountry.provider || <span className="gf-map-tbd">Planned</span>}</dd>
              </div>
            </dl>
          </>
        ) : hoveredShape ? (
          <>
            <span className="gf-coverage-badge is-soon">Not covered yet</span>
            <h3>{hoveredShape.name}</h3>
            <p className="gf-map-card__note">
              {hoveredShape.name} is not in the Staavlo payout plan yet.
            </p>
          </>
        ) : (
          <>
            <span className="gf-coverage-badge">Africa coverage</span>
            <h3>{countries.length} payout corridors listed</h3>
            <p className="gf-map-card__note">
              Highlighted countries are in the Staavlo payout plan. Hover or tap a country on the
              map to see its status, currency, payout methods and provider.
            </p>
          </>
        )}
      </aside>
    </div>
  );
}
