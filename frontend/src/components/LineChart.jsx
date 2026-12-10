import { useEffect, useMemo, useRef, useState } from "react";
import { formatLongDate } from "../format";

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

function formatAxisDate(s, spanDays) {
  // "Oct 25" is ambiguous (day or year?), so longer spans show the full year
  const opts = spanDays <= 45 ? { month: "short", day: "numeric" } : { month: "short", year: "numeric" };
  return parseDate(s).toLocaleDateString(undefined, opts);
}


/**
 * Line chart for one or more series sharing the same dates.
 *
 * series: [{ id, label, color, values: number[] }]  (values align with `dates`)
 * dates:  ["YYYY-MM-DD", ...]
 * The first series gets a light area wash when `area` is set. Hover or use the
 * arrow keys to read every series at a date; `summary` is read by screen readers.
 */
export default function LineChart({ dates, series, formatValue, formatTick = formatValue, area = false, baseline, summary }) {
  const wrapRef = useRef(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState(null); // index into dates (parent remounts us when data changes)

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = dates.length;
  const geo = useMemo(() => {
    if (!n || !width) return null;
    const all = series.flatMap((s) => s.values).concat(baseline != null ? [baseline] : []);
    const lo = Math.min(...all);
    const hi = Math.max(...all);
    const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.02 || 1;
    const yMin = lo - pad;
    const yMax = hi + pad;
    const innerW = width - MARGIN.left - MARGIN.right;
    const innerH = HEIGHT - MARGIN.top - MARGIN.bottom;
    const x = (i) => MARGIN.left + (n === 1 ? innerW / 2 : (i / (n - 1)) * innerW);
    const y = (v) => MARGIN.top + (1 - (v - yMin) / (yMax - yMin)) * innerH;
    const baseY = MARGIN.top + innerH;
    const paths = series.map((s) => s.values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(""));
    const areaPath = area ? `${paths[0]}L${x(n - 1).toFixed(1)},${baseY}L${x(0).toFixed(1)},${baseY}Z` : null;
    const spanDays = (parseDate(dates[n - 1]) - parseDate(dates[0])) / 86400000;
    const yTicks = niceTicks(yMin, yMax).map((v) => ({ v, y: y(v) }));
    const xCount = Math.max(2, Math.min(5, Math.floor(innerW / 110)));
    const xTicks = Array.from({ length: xCount }, (_, k) => Math.round((k / (xCount - 1)) * (n - 1)))
      .map((i) => ({ i, x: x(i), label: formatAxisDate(dates[i], spanDays) }));
    return { x, y, paths, areaPath, yTicks, xTicks, innerW, baseY };
  }, [dates, series, width, n, area, baseline]);

  const indexAt = (clientX) => {
    const rect = wrapRef.current.getBoundingClientRect();
    const rel = (clientX - rect.left - MARGIN.left) / geo.innerW;
    return Math.max(0, Math.min(n - 1, Math.round(rel * (n - 1))));
  };

  const onKeyDown = (e) => {
    if (!geo) return;
    const last = n - 1;
    if (e.key === "ArrowLeft") { e.preventDefault(); setActive((i) => Math.max(0, (i ?? last) - 1)); }
    else if (e.key === "ArrowRight") { e.preventDefault(); setActive((i) => Math.min(last, (i ?? last - 1) + 1)); }
    else if (e.key === "Home") { e.preventDefault(); setActive(0); }
    else if (e.key === "End") { e.preventDefault(); setActive(last); }
    else if (e.key === "Escape") setActive(null);
  };

  const hovered = active != null && geo && active < n;
  const readout = hovered
    ? `${formatLongDate(dates[active])}: ` + series.map((s) => `${s.label} ${formatValue(s.values[active])}`).join(", ")
    : "";

  return (
    <div className="chart" ref={wrapRef}>
      {geo && (
        <svg
          className="chart-svg" width={width} height={HEIGHT}
          role="img" aria-label={`${summary} Use the left and right arrow keys to read values by date.`} tabIndex={0}
          onPointerMove={(e) => setActive(indexAt(e.clientX))}
          onPointerLeave={() => setActive(null)}
          onKeyDown={onKeyDown}
          onBlur={() => setActive(null)}
        >
          {geo.yTicks.map((t) => (
            <g key={t.v}>
              <line className="chart-grid" x1={MARGIN.left} x2={MARGIN.left + geo.innerW} y1={t.y} y2={t.y} />
              <text className="chart-tick" x={MARGIN.left + geo.innerW + 8} y={t.y} dominantBaseline="middle">{formatTick(t.v)}</text>
            </g>
          ))}
          {baseline != null && (
            <line className="chart-baseline" x1={MARGIN.left} x2={MARGIN.left + geo.innerW} y1={geo.y(baseline)} y2={geo.y(baseline)} />
          )}
          {geo.xTicks.map((t, k) => (
            <text key={t.i} className="chart-tick" x={t.x} y={HEIGHT - 6}
              textAnchor={k === 0 ? "start" : k === geo.xTicks.length - 1 ? "end" : "middle"}>
              {t.label}
            </text>
          ))}
          {geo.areaPath && <path className="chart-area" d={geo.areaPath} style={{ fill: series[0].color }} />}
          {/* Draw later series first so the primary series sits on top */}
          {[...series].reverse().map((s) => {
            const i = series.indexOf(s);
            return <path key={s.id} className="chart-line" d={geo.paths[i]} style={{ stroke: s.color }} />;
          })}
          {hovered && (
            <g>
              <line className="chart-crosshair" x1={geo.x(active)} x2={geo.x(active)} y1={MARGIN.top} y2={geo.baseY} />
              {series.map((s) => (
                <circle key={s.id} className="chart-dot" cx={geo.x(active)} cy={geo.y(s.values[active])} r={4.5} style={{ fill: s.color }} />
              ))}
            </g>
          )}
        </svg>
      )}
      {hovered && (
        <div
          className="chart-tooltip"
          style={{
            left: Math.min(Math.max(geo.x(active), 80), width - MARGIN.right - 80),
            top: Math.max(Math.min(...series.map((s) => geo.y(s.values[active]))) - 28 - 22 * series.length, 0),
          }}
          aria-hidden="true"
        >
          {series.length === 1 ? (
            <strong>{formatValue(series[0].values[active])}</strong>
          ) : (
            series.map((s) => (
              <div key={s.id} className="chart-tip-row">
                <i className="chart-key" style={{ background: s.color }} />
                <strong>{formatValue(s.values[active])}</strong>
                <span>{s.label}</span>
              </div>
            ))
          )}
          <span>{formatLongDate(dates[active])}</span>
        </div>
      )}
      <span className="sr-only" aria-live="polite">{readout}</span>
    </div>
  );
}
