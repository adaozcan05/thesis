"""
Company filings and reported financials from SEC EDGAR (free, no API key).

- Ticker -> CIK (the SEC's company id) via EDGAR's entity search.
- Recent filings (10-K, 10-Q, 8-K, 20-F, 6-K) with links to the documents.
- Annual financials from XBRL "company facts": what the company reported in
  its annual reports, not estimates. Both US GAAP and IFRS tags are read, so
  foreign filers such as ASML (20-F) work too.

Only companies that file with the SEC are covered; most non-US listings
(e.g. RR.L, MC.PA) are not. The SEC asks apps to identify themselves in the
User-Agent; set SEC_USER_AGENT (e.g. "Thesis app you@example.com") to
include a contact address. Responses are cached to stay well within the
SEC's 10-requests-per-second fair-access limit.
"""
import logging
import os
import re
from datetime import date

import httpx

from .market_data import MarketDataError, _cached

logger = logging.getLogger(__name__)

USER_AGENT = os.getenv("SEC_USER_AGENT", "Thesis investment-club research app")
FILING_FORMS = {
    "10-K": "Annual report",
    "10-K/A": "Annual report (amended)",
    "20-F": "Annual report (foreign issuer)",
    "20-F/A": "Annual report (foreign issuer, amended)",
    "40-F": "Annual report (Canadian issuer)",
    "10-Q": "Quarterly report",
    "8-K": "Current report (material event)",
    "6-K": "Interim report (foreign issuer)",
}
ANNUAL_REPORT_FORMS = ("10-K", "20-F", "40-F")
YEARS = 4  # fiscal years shown

# (key, label, kind, candidate tags in priority order). kind: "flow" (over a year) or "instant" (at year end)
METRICS = [
    ("revenue", "Revenue", "flow", ["us-gaap:Revenues", "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax",
                                   "us-gaap:SalesRevenueNet", "ifrs-full:Revenue"]),
    ("gross_profit", "Gross profit", "flow", ["us-gaap:GrossProfit", "ifrs-full:GrossProfit"]),
    ("operating_income", "Operating income", "flow", ["us-gaap:OperatingIncomeLoss", "ifrs-full:ProfitLossFromOperatingActivities"]),
    ("net_income", "Net income", "flow", ["us-gaap:NetIncomeLoss", "ifrs-full:ProfitLossAttributableToOwnersOfParent",
                                          "us-gaap:ProfitLoss", "ifrs-full:ProfitLoss"]),
    ("eps_diluted", "Diluted EPS", "flow", ["us-gaap:EarningsPerShareDiluted", "ifrs-full:DilutedEarningsPerShare"]),
    ("operating_cash_flow", "Operating cash flow", "flow", ["us-gaap:NetCashProvidedByUsedInOperatingActivities",
                                                            "ifrs-full:CashFlowsFromUsedInOperatingActivities"]),
    ("capex", "Capital expenditure", "flow", ["us-gaap:PaymentsToAcquirePropertyPlantAndEquipment",
                                              "us-gaap:PaymentsToAcquireProductiveAssets",
                                              "ifrs-full:PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities"]),
    ("rnd", "R&D expense", "flow", ["us-gaap:ResearchAndDevelopmentExpense", "ifrs-full:ResearchAndDevelopmentExpense"]),
    ("cash", "Cash & equivalents", "instant", ["us-gaap:CashAndCashEquivalentsAtCarryingValue", "ifrs-full:CashAndCashEquivalents"]),
    ("long_term_debt", "Long-term debt", "instant", ["us-gaap:LongTermDebtNoncurrent", "us-gaap:LongTermDebt",
                                                     "ifrs-full:NoncurrentPortionOfNoncurrentBorrowings"]),
    ("equity", "Shareholders' equity", "instant", ["us-gaap:StockholdersEquity", "ifrs-full:EquityAttributableToOwnersOfParent",
                                                   "ifrs-full:Equity"]),
]

_client = httpx.Client(timeout=20, headers={"User-Agent": USER_AGENT, "Accept-Encoding": "gzip, deflate"})


def _get_json(url: str, **params):
    try:
        r = _client.get(url, params=params or None)
    except httpx.HTTPError as exc:
        raise MarketDataError("SEC EDGAR is unreachable right now") from exc
    if r.status_code == 404:
        return None
    if r.status_code != 200:
        logger.warning("SEC EDGAR %s returned %s", url, r.status_code)
        raise MarketDataError("SEC EDGAR is unavailable right now")
    return r.json()


def lookup_cik(ticker: str) -> tuple[int, str] | None:
    """(CIK, company name) for a ticker that files with the SEC, else None."""
    sec_ticker = ticker.upper().replace(".", "-")  # EDGAR writes share classes as BRK-B

    def fetch():
        data = _get_json("https://efts.sec.gov/LATEST/search-index", keysTyped=sec_ticker) or {}
        for hit in data.get("hits", {}).get("hits", []):
            tickers = [t.strip().upper() for t in (hit["_source"].get("tickers") or "").split(",")]
            if sec_ticker in tickers:
                name = re.sub(r"\s*\([^)]*\)\s*$", "", hit["_source"].get("entity", ""))
                return int(hit["_id"]), name
        return None

    return _cached(("sec-cik", sec_ticker), 24 * 3600, fetch)


def get_filings(cik: int, limit: int = 12) -> list[dict]:
    def fetch():
        data = _get_json(f"https://data.sec.gov/submissions/CIK{cik:010d}.json")
        if not data:
            return []
        recent = data.get("filings", {}).get("recent", {})
        out = []
        for i, form in enumerate(recent.get("form", [])):
            if form not in FILING_FORMS:
                continue
            accession = recent["accessionNumber"][i]
            desc = (recent.get("primaryDocDescription") or [""] * (i + 1))[i] or ""
            out.append({
                "form": form,
                "filed": recent["filingDate"][i],
                "period": (recent.get("reportDate") or [None] * (i + 1))[i] or None,
                # Companies often just repeat the form code as the description
                "description": desc if desc and desc.upper() != form else FILING_FORMS[form],
                "url": f"https://www.sec.gov/Archives/edgar/data/{cik}/{accession.replace('-', '')}/{recent['primaryDocument'][i]}",
            })
        return out

    filings = _cached(("sec-filings", cik), 3600, fetch)
    # The latest annual report is what analysts reach for first, so it always leads the list
    annual = next((f for f in filings if f["form"] in ANNUAL_REPORT_FORMS), None)
    rest = [f for f in filings if f is not annual]
    return ([annual] if annual else []) + rest[: limit - (1 if annual else 0)]


ANNUAL_FORMS = ("10-K", "20-F", "40-F")


def _annual_values(fact: dict, kind: str) -> tuple[str, dict[str, float]] | None:
    """(unit, {fiscal-year end date: value}) from annual reports.

    Flows must cover roughly a full year (annual reports also contain
    quarterly figures). When several filings report the same period, e.g. a
    prior-year comparative, the most recently filed value wins.
    """
    for unit, rows in fact.get("units", {}).items():
        by_end: dict[str, tuple[float, str]] = {}
        for row in rows:
            if not row.get("form", "").startswith(ANNUAL_FORMS):
                continue
            if kind == "flow":
                if "start" not in row:
                    continue
                days = (date.fromisoformat(row["end"]) - date.fromisoformat(row["start"])).days
                if not 330 <= days <= 380:
                    continue
            prev = by_end.get(row["end"])
            if prev is None or row.get("filed", "") >= prev[1]:
                by_end[row["end"]] = (row["val"], row.get("filed", ""))
        if by_end:
            return unit, {end: v for end, (v, _) in by_end.items()}
    return None


def get_financials(cik: int) -> dict:
    """Last few fiscal years of reported figures, plus a few derived ratios.

    Columns are fiscal years, identified by their end date (NVIDIA's year
    ends in January, Microsoft's in June). For each figure, the first tag in
    METRICS priority order that has a value for that year is used, because
    companies switch tags over time.
    """
    def fetch():
        data = _get_json(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik:010d}.json")
        facts = (data or {}).get("facts", {})
        series, units, currency = {}, {}, None
        for key, label, kind, tags in METRICS:
            merged = {}
            for tag in tags:
                taxonomy, name = tag.split(":")
                found = facts.get(taxonomy, {}).get(name)
                parsed = found and _annual_values(found, kind)
                if not parsed:
                    continue
                unit, values = parsed
                units.setdefault(key, unit)
                for end, v in values.items():
                    merged.setdefault(end, v)
            if merged:
                series[key] = merged
                if "/" not in units[key]:
                    currency = currency or units[key]
        if not series:
            return {"currency": None, "periods": [], "rows": []}

        # Fiscal years = period ends of full-year flows reported by at least two figures
        flow_keys = [k for k, _, kind, _ in METRICS if kind == "flow" and k in series]
        counts: dict[str, int] = {}
        for k in flow_keys:
            for end in series[k]:
                counts[end] = counts.get(end, 0) + 1
        periods = sorted(e for e, n in counts.items() if n >= min(2, len(flow_keys)))[-YEARS:]

        rows = [{"key": k, "label": label, "unit": units[k],
                 "values": {p: series[k][p] for p in periods if p in series[k]}}
                for k, label, _, _ in METRICS if k in series]

        def derived(key, label, unit, fn):
            vals = {}
            for i, p in enumerate(periods):
                try:
                    v = fn(p, periods[i - 1] if i else None)
                except (KeyError, ZeroDivisionError, TypeError):
                    continue
                if v is not None:
                    vals[p] = v
            if vals:
                rows.append({"key": key, "label": label, "unit": unit, "values": vals})

        rev = series.get("revenue", {})
        derived("revenue_growth", "Revenue growth", "pct", lambda p, prev: (rev[p] / rev[prev] - 1) * 100 if prev else None)
        derived("gross_margin", "Gross margin", "pct", lambda p, _: series["gross_profit"][p] / rev[p] * 100)
        derived("operating_margin", "Operating margin", "pct", lambda p, _: series["operating_income"][p] / rev[p] * 100)
        derived("net_margin", "Net margin", "pct", lambda p, _: series["net_income"][p] / rev[p] * 100)
        derived("free_cash_flow", "Free cash flow", currency or "USD",
                lambda p, _: series["operating_cash_flow"][p] - series["capex"][p])
        # Hide figures the company didn't report in the window shown
        rows = [r for r in rows if r["values"]]
        return {"currency": currency, "periods": periods, "rows": rows}

    return _cached(("sec-financials", cik), 6 * 3600, fetch)


def company_report(ticker: str) -> dict | None:
    """Everything the app shows for a ticker, or None if it isn't an SEC filer."""
    found = lookup_cik(ticker)
    if not found:
        return None
    cik, name = found
    return {"cik": cik, "name": name, "filings": get_filings(cik), "financials": get_financials(cik),
            "fetched": date.today().isoformat()}


def financials_as_text(report: dict) -> str:
    """Compact plain-text table for the AI's context."""
    fin = report["financials"]
    if not fin["rows"]:
        return ""
    lines = [(f"SEC-reported annual figures for {report['name']} (source: annual reports filed with SEC EDGAR; "
              f"currency {fin['currency']}; columns are fiscal years by their end date):")]
    for r in fin["rows"]:
        cells = []
        for p in fin["periods"]:
            v = r["values"].get(p)
            if v is None:
                cells.append(f"FY to {p}: n/a")
            elif r["unit"] == "pct":
                cells.append(f"FY to {p}: {v:.1f}%")
            elif "/" in r["unit"]:
                cells.append(f"FY to {p}: {v:.2f}")
            else:
                cells.append(f"FY to {p}: {v / 1e9:,.2f}bn")
        lines.append(f"- {r['label']}: " + "; ".join(cells))
    return "\n".join(lines)
