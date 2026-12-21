"""Market-wide views over the stored price universe.

Pure functions that take a DB connection so they are unit-testable. Nothing
here places orders or gives buy/sell recommendations — it only surfaces neutral
market data (today's moves, a symbol search, a symbol's latest close + news).
"""
from __future__ import annotations

from typing import Any


def latest_price_date(conn) -> str | None:
    row = conn.execute("SELECT MAX(date) AS d FROM prices").fetchone()
    return row["d"] if row and row["d"] else None


def latest_close(conn, symbol: str) -> dict | None:
    """Most recent stored close for a symbol, or None."""
    row = conn.execute(
        "SELECT symbol, exchange, date, open, close FROM prices "
        "WHERE symbol = ? ORDER BY date DESC LIMIT 1",
        (symbol.upper(),),
    ).fetchone()
    return dict(row) if row else None


def movers(conn, *, limit: int = 10) -> dict[str, Any]:
    """Top gainers and losers for the latest trading day.

    Change is intraday open->close %, because the price table stores OHLC but no
    previous close. This is labelled in the result so the UI can say so.
    """
    d = latest_price_date(conn)
    if not d:
        return {"date": None, "basis": "intraday open-close", "gainers": [], "losers": []}

    rows = conn.execute(
        "SELECT symbol, exchange, open, close, volume FROM prices "
        "WHERE date = ? AND open IS NOT NULL AND open > 0 AND close > 0",
        (d,),
    ).fetchall()

    items: list[dict] = []
    for r in rows:
        chg = 100.0 * (r["close"] - r["open"]) / r["open"]
        items.append({
            "symbol": r["symbol"],
            "exchange": r["exchange"],
            "open": r["open"],
            "close": r["close"],
            "volume": r["volume"],
            "change_pct": round(chg, 2),
        })

    gainers = sorted(
        (i for i in items if i["change_pct"] > 0),
        key=lambda x: x["change_pct"], reverse=True,
    )[:limit]
    losers = sorted(
        (i for i in items if i["change_pct"] < 0),
        key=lambda x: x["change_pct"],
    )[:limit]
    return {"date": d, "basis": "intraday open-close", "gainers": gainers, "losers": losers}


def search_tickers(conn, q: str, *, limit: int = 20) -> list[dict]:
    """Search the stored universe by symbol substring (case-insensitive).

    Ranks exact match first, then prefix, then substring, then alphabetical.
    Returns each symbol's latest close.
    """
    q = (q or "").strip().upper()
    if not q:
        return []
    like = f"%{q}%"
    prefix = f"{q}%"
    rows = conn.execute(
        "SELECT symbol, exchange, MAX(date) AS date, close "
        "FROM prices WHERE symbol LIKE ? "
        "GROUP BY symbol, exchange "
        "ORDER BY (symbol = ?) DESC, (symbol LIKE ?) DESC, symbol "
        "LIMIT ?",
        (like, q, prefix, limit),
    ).fetchall()
    return [dict(r) for r in rows]


def symbol_news(conn, symbol: str, *, limit: int = 5) -> list[dict]:
    """Recent news items entity-linked to a symbol."""
    rows = conn.execute(
        "SELECT n.id, n.title, n.url, n.published_at, n.summary, n.source "
        "FROM news n JOIN entity_links e "
        "  ON e.item_type = 'news' AND e.item_id = n.id "
        "WHERE e.symbol = ? "
        "ORDER BY COALESCE(n.published_at, n.fetched_at) DESC LIMIT ?",
        (symbol.upper(), limit),
    ).fetchall()
    return [dict(r) for r in rows]
