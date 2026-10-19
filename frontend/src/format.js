// Number formatting for market data.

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
  const s = `${Math.abs(value).toFixed(digits)}%`;
  if (!signed) return `${value.toFixed(digits)}%`;
  return value > 0 ? `+${s}` : value < 0 ? `−${s}` : s;
}

export function formatRatio(value) {
  return value == null ? "—" : `${value.toFixed(1)}×`;
}

export function formatNumber(value, digits = 2) {
  return value == null ? "—" : value.toFixed(digits);
}
