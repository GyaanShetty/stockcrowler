"""The goals -> plan engine.

Transparent and deterministic. Given the user's goals it:
  1. maps risk + horizon + age to a target asset allocation,
  2. scans the stored universe (prices, liquidity, momentum, news),
  3. grounds each bucket to a real, liquid instrument it actually saw,
  4. surfaces a few individual-stock ideas ranked by transparent signals,
  5. projects an illustrative outcome range.

Every number the plan shows is computed here; the LLM layer (narrative.py) only
describes what this engine produced. The plan carries an educational label and
never executes or places orders.
"""
from __future__ import annotations

from typing import Any, Optional

from pydantic import BaseModel, Field

from app.advisor.catalog import (
    BUCKET_LABEL,
    BUCKET_RETURN,
    BUCKET_VOL,
    instruments_for,
)

RISK_LEVELS = ("conservative", "moderate", "aggressive")
EQUITY_BUCKETS = ("equity_large", "equity_mid", "equity_small", "equity_intl")
ALL_BUCKETS = EQUITY_BUCKETS + ("debt", "gold", "cash")

# A tiny keyword -> symbol-substring map so constraints like "no banks" or
# "avoid IT" can be honoured for the satellite ideas we surface.
THEME_KEYWORDS: dict[str, tuple[str, ...]] = {
    "bank": ("BANK", "FINANC", "FIN "),
    "it": ("INFOSYS", "TCS", "WIPRO", "TECHM", "HCLTECH", "LTIM", "COFORGE"),
    "psu": ("PSU",),
    "tobacco": ("ITC", "GODFRY", "VST"),
    "alcohol": ("UNITDSPR", "RADICO", "UBL", "GLOBUSSPR"),
    "pharma": ("PHARMA", "CIPLA", "SUNPHARMA", "DRREDDY", "LUPIN", "AUROPHARMA"),
    "adani": ("ADANI",),
}


class GoalInput(BaseModel):
    """What the user tells us about their plan, in detail."""

    lump_sum: float = Field(0, ge=0, description="One-time amount available now (INR)")
    monthly: float = Field(0, ge=0, description="Monthly SIP capacity (INR)")
    horizon_years: float = Field(..., gt=0, le=60, description="Investment horizon")
    goal: str = Field("wealth", description="retirement|wealth|house|education|income|short_term")
    risk: str = Field("moderate", description="conservative|moderate|aggressive")
    age: Optional[int] = Field(None, ge=0, le=100)
    emergency_fund_months: float = Field(0, ge=0, description="Months of expenses already parked")
    constraints: list[str] = Field(default_factory=list, description="Free-text preferences/exclusions")
    existing_note: Optional[str] = Field(None, description="Anything about current holdings")


# --------------------------------------------------------------------------- #
# 1. Allocation model
# --------------------------------------------------------------------------- #
def _base_equity_pct(risk: str) -> float:
    return {"conservative": 40.0, "moderate": 65.0, "aggressive": 85.0}.get(risk, 65.0)


def target_allocation(
    risk: str,
    horizon_years: float,
    age: Optional[int] = None,
    goal: str = "wealth",
) -> dict[str, float]:
    """Return a {bucket: pct} allocation summing to 100.

    Rules (all transparent):
      * start from a risk-based equity weight,
      * clamp it hard for short horizons (you don't put school-fees-in-2-years
        money in small caps),
      * respect an age-based equity ceiling (~110 - age) when age is given,
      * split equity across cap sizes by risk,
      * fill the rest with debt, a fixed-ish gold hedge, and a cash sleeve.
    """
    risk = risk if risk in RISK_LEVELS else "moderate"
    equity = _base_equity_pct(risk)

    # Horizon clamp.
    if horizon_years < 3:
        equity = min(equity, 20.0)
    elif horizon_years < 5:
        equity = min(equity, 50.0)
    elif horizon_years >= 10:
        equity = min(95.0, equity + 10.0)

    # Income goal tilts away from equity.
    if goal == "income":
        equity = min(equity, 50.0)

    # Age ceiling.
    if age is not None:
        equity = min(equity, max(20.0, 110.0 - age))

    equity = max(0.0, min(95.0, equity))
    non_equity = 100.0 - equity

    # Equity cap-size split by risk (fractions of the equity sleeve).
    split = {
        "conservative": (0.80, 0.10, 0.00, 0.10),
        "moderate": (0.60, 0.20, 0.10, 0.10),
        "aggressive": (0.45, 0.25, 0.20, 0.10),
    }[risk]
    alloc = {
        "equity_large": equity * split[0],
        "equity_mid": equity * split[1],
        "equity_small": equity * split[2],
        "equity_intl": equity * split[3],
    }

    # Non-equity: gold hedge, cash sleeve, debt gets the rest.
    gold = min(10.0, non_equity * 0.33)
    cash = min(max(3.0, non_equity * 0.15), max(0.0, non_equity - gold))
    debt = max(0.0, non_equity - gold - cash)
    alloc["gold"] = gold
    alloc["cash"] = cash
    alloc["debt"] = debt

    return _normalise(alloc)


def _normalise(alloc: dict[str, float]) -> dict[str, float]:
    total = sum(alloc.values()) or 1.0
    out = {k: round(v * 100.0 / total, 1) for k, v in alloc.items()}
    # Fix rounding drift onto the biggest bucket.
    drift = round(100.0 - sum(out.values()), 1)
    if abs(drift) >= 0.1:
        biggest = max(out, key=out.get)
        out[biggest] = round(out[biggest] + drift, 1)
    return out


# --------------------------------------------------------------------------- #
# 2. Universe scan
# --------------------------------------------------------------------------- #
def _latest_date(conn) -> Optional[str]:
    row = conn.execute("SELECT MAX(date) d FROM prices").fetchone()
    return row["d"] if row and row["d"] else None


def _metrics(conn, symbol: str, latest: str, lookback_days: int = 120) -> dict[str, Any]:
    """Grounding metrics for one symbol from the stored price history."""
    row = conn.execute(
        "SELECT symbol, date, open, close, volume FROM prices "
        "WHERE symbol=? ORDER BY date DESC LIMIT 1",
        (symbol,),
    ).fetchone()
    if not row:
        return {}
    close = row["close"]
    vol = row["volume"] or 0.0
    out = {
        "symbol": symbol,
        "date": row["date"],
        "close": close,
        "volume": vol,
        "turnover": round((close or 0.0) * vol, 0),
        "intraday_pct": None,
        "momentum_pct": None,
        "news_count": 0,
    }
    if row["open"] and row["open"] > 0 and close:
        out["intraday_pct"] = round(100.0 * (close - row["open"]) / row["open"], 2)
    # Momentum from the oldest close we have within the lookback window.
    hist = conn.execute(
        "SELECT date, close FROM prices WHERE symbol=? AND date >= date(?, ?) "
        "ORDER BY date ASC LIMIT 1",
        (symbol, latest, f"-{lookback_days} days"),
    ).fetchone()
    if hist and hist["close"] and close and hist["date"] != row["date"]:
        out["momentum_pct"] = round(100.0 * (close - hist["close"]) / hist["close"], 2)
        out["momentum_from"] = hist["date"]
    nc = conn.execute(
        "SELECT COUNT(*) n FROM entity_links WHERE item_type='news' AND symbol=?",
        (symbol,),
    ).fetchone()
    out["news_count"] = nc["n"] if nc else 0
    return out


def scan_universe(conn, *, satellite_pool: int = 60) -> dict[str, Any]:
    """Summarise the stored universe and rank the most liquid individual stocks.

    Liquidity (price x volume turnover) is our proxy for 'large, investable,
    easy-to-exit' names — we don't have shares-outstanding, so we say 'most
    traded', never 'largest by market cap'.
    """
    latest = _latest_date(conn)
    summary: dict[str, Any] = {
        "as_of": latest,
        "universe_size": 0,
        "news_headlines": 0,
        "nav_rows": 0,
        "liquid_stocks": [],
    }
    if not latest:
        return summary

    summary["universe_size"] = conn.execute(
        "SELECT COUNT(DISTINCT symbol) n FROM prices"
    ).fetchone()["n"]
    summary["news_headlines"] = conn.execute("SELECT COUNT(*) n FROM news").fetchone()["n"]
    summary["nav_rows"] = conn.execute("SELECT COUNT(*) n FROM nav").fetchone()["n"]

    rows = conn.execute(
        "SELECT symbol, open, close, volume FROM prices "
        "WHERE date=? AND close>0 AND volume>0",
        (latest,),
    ).fetchall()
    stocks = []
    for r in rows:
        sym = r["symbol"]
        # Exclude ETFs / fund units — satellites are individual companies.
        if sym.endswith("BEES") or sym.endswith("ETF") or sym.endswith("IETF"):
            continue
        turnover = (r["close"] or 0.0) * (r["volume"] or 0.0)
        stocks.append({"symbol": sym, "close": r["close"], "volume": r["volume"],
                       "turnover": turnover,
                       "intraday_pct": (round(100.0 * (r["close"] - r["open"]) / r["open"], 2)
                                        if r["open"] and r["open"] > 0 else None)})
    stocks.sort(key=lambda x: x["turnover"], reverse=True)
    summary["liquid_stocks"] = stocks[:satellite_pool]
    return summary


# --------------------------------------------------------------------------- #
# 3. Constraints
# --------------------------------------------------------------------------- #
def _parse_constraints(constraints: list[str]) -> dict[str, Any]:
    text = " ".join(constraints).lower()
    excl_themes: list[str] = []
    for theme in THEME_KEYWORDS:
        if theme in text and any(w in text for w in ("no ", "avoid", "exclude", "without", "not ")):
            excl_themes.append(theme)
    return {
        "largecap_only": ("large cap only" in text or "only large" in text
                          or "largecap only" in text or "no mid" in text),
        "no_intl": ("no international" in text or "no intl" in text
                    or "india only" in text or "domestic only" in text),
        "no_small": "no small" in text or "no smallcap" in text,
        "exclude_themes": excl_themes,
        "wants_income": "income" in text or "dividend" in text,
        "raw": [c for c in constraints if c.strip()],
    }


def _excluded(symbol: str, name: str, themes: list[str]) -> bool:
    hay = f"{symbol} {name}".upper()
    for theme in themes:
        for kw in THEME_KEYWORDS.get(theme, ()):
            if kw.upper() in hay:
                return True
    return False


# --------------------------------------------------------------------------- #
# 4. Plan builder
# --------------------------------------------------------------------------- #
def _fv_lump(amount: float, annual: float, years: float) -> float:
    return amount * (1.0 + annual) ** years


def _fv_sip(monthly: float, annual: float, years: float) -> float:
    r = annual / 12.0
    n = int(round(years * 12))
    if r == 0:
        return monthly * n
    return monthly * (((1.0 + r) ** n - 1.0) / r)


def build_plan(conn, goal: GoalInput) -> dict[str, Any]:
    cons = _parse_constraints(goal.constraints)
    alloc = target_allocation(goal.risk, goal.horizon_years, goal.age, goal.goal)

    # Apply structural constraints by folding disallowed sleeves back into the
    # nearest sensible bucket, then renormalising.
    if cons["largecap_only"]:
        alloc["equity_large"] += alloc["equity_mid"] + alloc["equity_small"]
        alloc["equity_mid"] = alloc["equity_small"] = 0.0
    if cons["no_small"]:
        alloc["equity_mid"] += alloc["equity_small"]
        alloc["equity_small"] = 0.0
    if cons["no_intl"]:
        alloc["equity_large"] += alloc["equity_intl"]
        alloc["equity_intl"] = 0.0
    alloc = _normalise(alloc)

    scan = scan_universe(conn)
    latest = scan["as_of"]

    # Ground each non-zero bucket to the first catalog instrument present in the
    # scanned universe.
    lump = goal.lump_sum
    annual_sip = goal.monthly * 12.0
    legs: list[dict[str, Any]] = []
    for bucket in ALL_BUCKETS:
        pct = alloc.get(bucket, 0.0)
        if pct <= 0:
            continue
        chosen = None
        for inst in instruments_for(bucket):
            if not latest:
                break
            m = _metrics(conn, inst.symbol, latest)
            if m:  # present in the scan
                chosen = (inst, m)
                break
        leg: dict[str, Any] = {
            "bucket": bucket,
            "label": BUCKET_LABEL[bucket],
            "target_pct": pct,
            "lump_amount": round(lump * pct / 100.0, 0),
            "monthly_amount": round(goal.monthly * pct / 100.0, 0),
            "assumed_return_pct": round(BUCKET_RETURN[bucket] * 100, 1),
        }
        if chosen:
            inst, m = chosen
            leg["instrument"] = {
                "symbol": inst.symbol,
                "name": inst.name,
                "kind": inst.kind,
                "why": inst.why,
            }
            leg["evidence"] = {
                "close": m["close"],
                "as_of": m["date"],
                "volume": m["volume"],
                "source": "nse_bhavcopy_udiff",
            }
            if m["close"]:
                if leg["lump_amount"]:
                    leg["approx_units_lump"] = round(leg["lump_amount"] / m["close"], 2)
        else:
            leg["instrument"] = None
            leg["note"] = ("No liquid tracker for this sleeve was found in the "
                           "latest scan; hold the amount in your cash sleeve or a "
                           "comparable index fund until one is available.")
        legs.append(leg)

    satellites = _satellite_ideas(conn, scan, goal, cons)

    # Illustrative outcome range.
    mu = sum(alloc.get(b, 0.0) / 100.0 * BUCKET_RETURN[b] for b in ALL_BUCKETS)
    vol = (sum((alloc.get(b, 0.0) / 100.0 * BUCKET_VOL[b]) ** 2 for b in ALL_BUCKETS)) ** 0.5
    y = goal.horizon_years
    bands = {}
    for name, rate in (("low", max(0.0, mu - vol)), ("expected", mu), ("high", mu + vol)):
        bands[name] = round(_fv_lump(lump, rate, y) + _fv_sip(goal.monthly, rate, y), 0)
    invested = round(lump + annual_sip * y, 0)

    buffer_flag = None
    if goal.emergency_fund_months < 6:
        buffer_flag = ("Build an emergency fund of ~6 months' expenses (in the "
                       "cash/liquid sleeve) before taking equity risk — you report "
                       f"{goal.emergency_fund_months:g} months.")

    return {
        "goal": goal.model_dump(),
        "as_of": latest,
        "scan": {k: scan[k] for k in ("universe_size", "news_headlines", "nav_rows", "as_of")},
        "allocation": alloc,
        "legs": legs,
        "satellites": satellites,
        "projection": {
            "horizon_years": y,
            "total_invested": invested,
            "expected_return_pct": round(mu * 100, 1),
            "assumed_volatility_pct": round(vol * 100, 1),
            "corpus_range": bands,
            "basis": ("Illustrative only. Compounds your lump sum and SIP at "
                      "long-run asset-class assumptions; markets do not deliver "
                      "steady returns and these figures are not guaranteed."),
        },
        "constraints_applied": cons,
        "buffer_warning": buffer_flag,
        "disclaimer": DISCLAIMER,
    }


def _satellite_ideas(conn, scan, goal: GoalInput, cons) -> list[dict[str, Any]]:
    """A few individual-stock ideas, ranked by liquidity + momentum + news.

    These are explicitly satellite ('do your own research') — the core is the
    ETF legs above. We skip them entirely for very short horizons or when the
    user asked to stay large-cap-only (ETFs already cover that).
    """
    if goal.horizon_years < 3 or cons["largecap_only"]:
        return []
    latest = scan["as_of"]
    pool = scan["liquid_stocks"][:40]
    if not pool:
        return []
    ranked = []
    for s in pool:
        m = _metrics(conn, s["symbol"], latest)
        if not m:
            continue
        name = s["symbol"]
        if _excluded(s["symbol"], name, cons["exclude_themes"]):
            continue
        liq_rank = pool.index(s)  # 0 = most traded
        score = (40 - liq_rank)  # liquidity: more traded = higher
        reasons = [f"Among the {len(pool)} most-traded NSE names today "
                   f"(turnover rank #{liq_rank + 1})"]
        if m.get("momentum_pct") is not None:
            score += max(-10, min(10, m["momentum_pct"] / 2))
            reasons.append(f"{m['momentum_pct']:+.1f}% since {m.get('momentum_from')}")
        elif m.get("intraday_pct") is not None:
            reasons.append(f"{m['intraday_pct']:+.1f}% on the day")
        if m.get("news_count"):
            score += 3
            reasons.append(f"{m['news_count']} recent news item(s) linked")
        ranked.append({
            "symbol": s["symbol"],
            "close": m["close"],
            "as_of": m["date"],
            "score": round(score, 1),
            "reasons": reasons,
        })
    ranked.sort(key=lambda x: x["score"], reverse=True)
    return ranked[:5]


DISCLAIMER = (
    "Educational tool, not investment advice. This plan is generated by "
    "transparent rules over public market data — it is not from a SEBI-registered "
    "investment adviser and is not personalised to your full financial situation. "
    "Instrument names are examples that fit each sleeve, not buy calls. Verify "
    "every figure, read scheme documents, and consider a registered adviser before "
    "investing. Past performance and assumed returns do not guarantee future results."
)
