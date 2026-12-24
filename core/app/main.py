"""Local REST API for Stock Crowler.

One flow: the user describes their plan in detail, the engine scans the stored
universe (NSE tickers + prices, mutual-fund NAVs, news) and returns a concrete,
reasoned investment plan. Binds to 127.0.0.1 only — nothing is exposed off the
machine, and the API is read-only with respect to the outside world (the only
writes are into the local SQLite store during a scan refresh).
"""
from __future__ import annotations

from datetime import date, timedelta

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import __version__
from app.advisor import GoalInput, build_plan
from app.advisor.engine import scan_universe
from app.advisor.narrative import generate_narrative
from app.config import settings
from app.db import session

app = FastAPI(title="Stock Crowler Core", version=__version__)

# Local-first: allow any localhost origin (Vite dev server, the desktop shell,
# the extension panel) plus the Tauri scheme. The server binds to 127.0.0.1.
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"^(https?://(localhost|127\.0\.0\.1)(:\d+)?|tauri://localhost)$",
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


def _last_weekday(d: date) -> date:
    while d.weekday() >= 5:  # Sat/Sun
        d -= timedelta(days=1)
    return d


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "version": __version__, "app": "stock-crowler"}


@app.get("/scan/status")
def scan_status() -> dict:
    """What the scanner currently knows: universe size, freshness, news count."""
    with session() as conn:
        s = scan_universe(conn)
    return {
        "as_of": s["as_of"],
        "universe_size": s["universe_size"],
        "news_headlines": s["news_headlines"],
        "nav_rows": s["nav_rows"],
        "ready": bool(s["as_of"]),
    }


@app.post("/scan/refresh")
def scan_refresh() -> dict:
    """Pull fresh data from the public sources into the local store.

    Each source is independent: if one is blocked (e.g. from a datacenter IP),
    the others still land. Returns a per-source result so the UI can be honest
    about what actually refreshed.
    """
    results: dict[str, object] = {}
    with session() as conn:
        # NSE EOD prices (the ticker universe).
        try:
            from app.crawlers.bhavcopy import run_eod_pull

            d = _last_weekday(date.today() - timedelta(days=1))
            results["prices"] = {"ok": True, "rows": run_eod_pull(conn, d), "as_of": d.isoformat()}
        except Exception as exc:  # noqa: BLE001
            results["prices"] = {"ok": False, "error": f"{type(exc).__name__}: {exc}"}
        # AMFI mutual-fund NAVs.
        try:
            from app.crawlers.amfi import run_nav_pull

            results["navs"] = {"ok": True, "rows": run_nav_pull(conn)}
        except Exception as exc:  # noqa: BLE001
            results["navs"] = {"ok": False, "error": f"{type(exc).__name__}: {exc}"}
        # Market news headlines.
        try:
            from app.crawlers.news import run_news_sweep

            results["news"] = {"ok": True, "rows": run_news_sweep(conn)}
        except Exception as exc:  # noqa: BLE001
            results["news"] = {"ok": False, "error": f"{type(exc).__name__}: {exc}"}
    return {"results": results}


@app.get("/advisor/questions")
def advisor_questions() -> dict:
    """The detailed intake form the UI renders, in order."""
    return {
        "fields": [
            {"id": "lump_sum", "label": "Lump sum you can invest now (₹)", "type": "number", "min": 0, "placeholder": "e.g. 200000"},
            {"id": "monthly", "label": "How much can you invest every month (₹)", "type": "number", "min": 0, "placeholder": "e.g. 25000"},
            {"id": "horizon_years", "label": "For how many years? (your time horizon)", "type": "number", "min": 1, "max": 50, "placeholder": "e.g. 15"},
            {"id": "goal", "label": "What is this money for?", "type": "select", "options": [
                {"value": "wealth", "label": "Build long-term wealth"},
                {"value": "retirement", "label": "Retirement"},
                {"value": "house", "label": "Buy a house"},
                {"value": "education", "label": "Child's education"},
                {"value": "income", "label": "Regular income"},
                {"value": "short_term", "label": "A short-term goal"},
            ]},
            {"id": "risk", "label": "How would you handle a 30% drop in a year?", "type": "select", "options": [
                {"value": "conservative", "label": "I'd panic / can't afford losses (Conservative)"},
                {"value": "moderate", "label": "I'd be uneasy but hold (Moderate)"},
                {"value": "aggressive", "label": "I'd buy more — I'm in it for the long run (Aggressive)"},
            ]},
            {"id": "age", "label": "Your age (optional)", "type": "number", "min": 18, "max": 100, "optional": True, "placeholder": "e.g. 32"},
            {"id": "emergency_fund_months", "label": "Months of expenses already saved as emergency fund", "type": "number", "min": 0, "optional": True, "placeholder": "e.g. 6"},
            {"id": "constraints", "label": "Any preferences or things to avoid? (free text)", "type": "textarea", "optional": True,
             "placeholder": "e.g. India only, no tobacco, large cap only, want dividend income"},
            {"id": "existing_note", "label": "Anything about what you already hold? (optional)", "type": "textarea", "optional": True,
             "placeholder": "e.g. I already have ₹3L in a Nifty index fund"},
        ],
    }


@app.post("/advisor/plan")
def advisor_plan(goal: GoalInput, explain: bool = True) -> dict:
    """Scan the universe and return a concrete, reasoned plan for these goals."""
    with session() as conn:
        plan = build_plan(conn, goal)
    if explain:
        plan["narrative"] = generate_narrative(plan)
    return plan


def main() -> None:
    import uvicorn

    uvicorn.run(app, host=settings.api_host, port=settings.api_port, log_level="info")


if __name__ == "__main__":
    main()
