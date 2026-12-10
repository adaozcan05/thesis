// Formatting for prices, percentages and dates.

export function formatPrice(value, currency) {
  if (value == null) return "—";
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency || "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return value.toFixed(2); // unknown currency code
  }
}

export function formatCompactMoney(value, currency) {
  if (value == null) return "—";
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency || "USD",
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(value);
  } catch {
    return new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(value);
  }
}

export function formatPct(value, { signed = false, digits = 2 } = {}) {
  if (value == null) return "—";
  if (Math.abs(value) < 0.5 * 10 ** -digits) value = 0; // avoid "−0.0%"
  const s = `${Math.abs(value).toFixed(digits)}%`;
  if (!signed) return `${value.toFixed(digits)}%`;
  return value > 0 ? `+${s}` : value < 0 ? `−${s}` : s;
}

// "up" or "down" for colouring a signed figure
export function toneOf(value) {
  return value == null || value === 0 ? null : value > 0 ? "up" : "down";
}

export function formatRatio(value) {
  return value == null ? "—" : `${value.toFixed(1)}×`;
}

export function formatNumber(value, digits = 2) {
  return value == null ? "—" : value.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

// The API returns UTC timestamps without a timezone suffix
export function parseUtc(dateStr) {
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(dateStr) ? dateStr : `${dateStr}Z`);
}

export function timeAgo(dateStr) {
  if (!dateStr) return "";
  const mins = Math.round((Date.now() - parseUtc(dateStr)) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return days < 30 ? `${days}d ago` : formatDate(dateStr);
}

export function formatTime(dateStr) {
  return parseUtc(dateStr).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function formatDate(dateStr) {
  return parseUtc(dateStr).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

// For "YYYY-MM-DD" market dates (no time zone): "Mon, 19 Oct 2026"
export function formatLongDate(isoDay) {
  const [y, m, d] = isoDay.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

// For "YYYY-MM-DD" market dates: "19 Oct 2026"
export function formatDay(isoDay) {
  const [y, m, d] = isoDay.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
