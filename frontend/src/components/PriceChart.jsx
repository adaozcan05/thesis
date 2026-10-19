import { useEffect, useMemo, useRef, useState } from "react";
import { formatPrice } from "../format";

const HEIGHT = 220;
const MARGIN = { top: 14, right: 64, bottom: 26, left: 4 };

// Round tick steps: 1, 2, 2.5, 5 × 10^n
function niceTicks(min, max, count = 4) {
  const raw = (max - min) / count || 1;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const ticks = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) ticks.push(v);
  return ticks;
}

function parseDate(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function formatAxisDate(s, range) {
  // "Oct 25" is ambiguous (day or year?), so longer ranges show the full year
  const opts = range === "1m" ? { month: "short", day: "numeric" } : { month: "short", year: "numeric" };
  return parseDate(s).toLocaleDateString(undefined, opts);
}

function formatTooltipDate(s) {
  return parseDate(s).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

export default function PriceChart({ points, currency, range }) {
  const wrapRef = useRef(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState(null); // index of the hovered point (the parent remounts us when data changes)

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const geo = useMemo(() => {
    if (!points?.length || !width) return null;
    const closes = points.map((p) => p.close);
    const lo = Math.min(...closes);
    const hi = Math.max(...closes);
    const pad = (hi - lo) * 0.08 || hi * 0.02 || 1;
    const yMin = lo - pad;
    const yMax = hi + pad;
    const innerW = width - MARGIN.left - MARGIN.right;
    const innerH = HEIGHT - MARGIN.top - MARGIN.bottom;
    const x = (i) => MARGIN.left + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
    const y = (v) => MARGIN.top + (1 - (v - yMin) / (yMax - yMin)) * innerH;

    const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.close).toFixed(1)}`).join("");
    const baseY = MARGIN.top + innerH;
    const area = `${line}L${x(points.length - 1).toFixed(1)},${baseY}L${x(0).toFixed(1)},${baseY}Z`;
    const yTicks = niceTicks(yMin, yMax).map((v) => ({ v, y: y(v) }));
    const xCount = Math.max(2, Math.min(5, Math.floor(innerW / 110)));
    const xTicks = Array.from({ length: xCount }, (_, k) => Math.round((k / (xCount - 1)) * (points.length - 1)))
      .map((i) => ({ i, x: x(i), label: formatAxisDate(points[i].date, range) }));
    return { x, y, line, area, yTicks, xTicks, innerW, baseY, lo, hi };
  }, [points, width, range]);

  const indexAt = (clientX) => {
    const rect = wrapRef.current.getBoundingClientRect();
    const rel = (clientX - rect.left - MARGIN.left) / geo.innerW;
    return Math.max(0, Math.min(points.length - 1, Math.round(rel * (points.length - 1))));
  };

  const onKeyDown = (e) => {
    if (!geo) return;
    const last = points.length - 1;
    if (e.key === "ArrowLeft") { e.preventDefault(); setActive((i) => Math.max(0, (i ?? last) - 1)); }
    else if (e.key === "ArrowRight") { e.preventDefault(); setActive((i) => Math.min(last, (i ?? last - 1) + 1)); }
    else if (e.key === "Home") { e.preventDefault(); setActive(0); }
    else if (e.key === "End") { e.preventDefault(); setActive(last); }
    else if (e.key === "Escape") setActive(null);
  };

  const first = points?.[0];
  const lastPt = points?.[points.length - 1];
  const summary = first && lastPt
    ? `Price chart from ${formatTooltipDate(first.date)} to ${formatTooltipDate(lastPt.date)}: ` +
      `started at ${formatPrice(first.close, currency)}, ended at ${formatPrice(lastPt.close, currency)}, ` +
      `low ${formatPrice(geo?.lo ?? Math.min(...points.map((p) => p.close)), currency)}, ` +
      `high ${formatPrice(geo?.hi ?? Math.max(...points.map((p) => p.close)), currency)}. ` +
      "Use the left and right arrow keys to read individual prices."
    : "No price data";

  const hovered = active != null && geo ? points[active] : null;

  return (
    <div className="pc" ref={wrapRef}>
      {geo && (
        <svg
          className="pc-svg" width={width} height={HEIGHT}
          role="img" aria-label={summary} tabIndex={0}
          onPointerMove={(e) => setActive(indexAt(e.clientX))}
          onPointerLeave={() => setActive(null)}
          onKeyDown={onKeyDown}
          onBlur={() => setActive(null)}
        >
          {geo.yTicks.map((t) => (
            <g key={t.v}>
              <line className="pc-grid" x1={MARGIN.left} x2={MARGIN.left + geo.innerW} y1={t.y} y2={t.y} />
              <text className="pc-tick" x={MARGIN.left + geo.innerW + 8} y={t.y} dominantBaseline="middle">
                {formatPrice(t.v, currency).replace(/\.00$/, "")}
              </text>
            </g>
          ))}
          {geo.xTicks.map((t, k) => (
            <text key={t.i} className="pc-tick" x={t.x} y={HEIGHT - 6}
              textAnchor={k === 0 ? "start" : k === geo.xTicks.length - 1 ? "end" : "middle"}>
              {t.label}
            </text>
          ))}
          <path className="pc-area" d={geo.area} />
          <path className="pc-line" d={geo.line} />
          {hovered && (
            <g>
              <line className="pc-crosshair" x1={geo.x(active)} x2={geo.x(active)} y1={MARGIN.top} y2={geo.baseY} />
              <circle className="pc-dot" cx={geo.x(active)} cy={geo.y(hovered.close)} r={4.5} />
            </g>
          )}
        </svg>
      )}
      {hovered && (
        <div
          className="pc-tooltip"
          style={{
            left: Math.min(Math.max(geo.x(active), 70), width - MARGIN.right - 70),
            top: Math.max(geo.y(hovered.close) - 64, 0),
          }}
          aria-hidden="true"
        >
          <strong>{formatPrice(hovered.close, currency)}</strong>
          <span>{formatTooltipDate(hovered.date)}</span>
        </div>
      )}
      {/* Screen readers get the summary via aria-label; this live region announces keyboard reads */}
      <span className="sr-only" aria-live="polite">
        {hovered ? `${formatTooltipDate(hovered.date)}: ${formatPrice(hovered.close, currency)}` : ""}
      </span>
    </div>
  );
}
