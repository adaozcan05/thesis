import { useMemo } from "react";
import { formatPrice, formatLongDate } from "../format";
import LineChart from "./LineChart";

/** A single stock's closing prices. */
export default function PriceChart({ points, currency }) {
  const dates = useMemo(() => points.map((p) => p.date), [points]);
  const series = useMemo(() => [{ id: "close", label: "Close", color: "var(--series-price)", values: points.map((p) => p.close) }], [points]);

  const closes = series[0].values;
  const summary = points.length
    ? `Price chart from ${formatLongDate(dates[0])} to ${formatLongDate(dates[dates.length - 1])}: ` +
      `started at ${formatPrice(closes[0], currency)}, ended at ${formatPrice(closes[closes.length - 1], currency)}, ` +
      `low ${formatPrice(Math.min(...closes), currency)}, high ${formatPrice(Math.max(...closes), currency)}.`
    : "No price data.";

  return (
    <LineChart
      dates={dates}
      series={series}
      area
      summary={summary}
      formatValue={(v) => formatPrice(v, currency)}
      formatTick={(v) => formatPrice(v, currency).replace(/\.00$/, "")}
    />
  );
}
