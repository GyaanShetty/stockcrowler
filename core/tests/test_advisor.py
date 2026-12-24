"""Tests for the goals -> plan advisor engine and its API."""
from __future__ import annotations

import pytest

from app.advisor import GoalInput, build_plan, target_allocation
from app.advisor.engine import EQUITY_BUCKETS, scan_universe
from app.advisor.narrative import template_narrative
from app.db import session

# Catalog primaries we seed so the engine can ground every sleeve.
SEED = {
    "NIFTYBEES": 290.0, "MID150BEES": 232.0, "HDFCSML250": 180.0,
    "MON100": 282.0, "LTGILTBEES": 29.0, "GOLDBEES": 101.0, "LIQUIDBEES": 999.0,
    # a few individual stocks for the satellite ranking
    "RELIANCE": 1400.0, "HDFCBANK": 865.0, "ITC": 420.0, "TCS": 3100.0,
}


def _seed(conn, d="2026-12-23"):
    for sym, px in SEED.items():
        conn.execute(
            "INSERT OR REPLACE INTO prices "
            "(symbol, exchange, date, open, high, low, close, volume, source, fetched_at) "
            "VALUES (?,?,?,?,?,?,?,?,?,?)",
            (sym, "NSE", d, px * 0.99, px, px * 0.98, px, 1_000_000, "test", "x"),
        )
    conn.commit()


def _equity(alloc):
    return sum(alloc[b] for b in EQUITY_BUCKETS)


# --------------------------------------------------------------------------- #
# allocation model
# --------------------------------------------------------------------------- #
def test_allocation_sums_to_100():
    for risk in ("conservative", "moderate", "aggressive"):
        for h in (1, 4, 8, 20):
            alloc = target_allocation(risk, h)
            assert abs(sum(alloc.values()) - 100.0) < 0.2, (risk, h, alloc)


def test_aggressive_long_holds_more_equity_than_conservative():
    agg = _equity(target_allocation("aggressive", 20))
    con = _equity(target_allocation("conservative", 20))
    assert agg > con


def test_short_horizon_caps_equity_hard():
    alloc = target_allocation("aggressive", 2)  # 2-year goal
    assert _equity(alloc) <= 20.5
    # ...so debt+cash dominate
    assert alloc["debt"] + alloc["cash"] >= 60


def test_age_ceiling_limits_equity():
    young = _equity(target_allocation("aggressive", 20, age=25))
    old = _equity(target_allocation("aggressive", 20, age=70))
    assert old < young
    assert old <= 40.5  # 110 - 70


# --------------------------------------------------------------------------- #
# plan builder
# --------------------------------------------------------------------------- #
def test_plan_grounds_every_sleeve_to_a_real_instrument(tmp_path):
    db = tmp_path / "t.db"
    with session(db) as conn:
        _seed(conn)
        plan = build_plan(conn, GoalInput(lump_sum=100000, monthly=10000,
                                          horizon_years=15, risk="moderate"))
    assert plan["as_of"] == "2026-12-23"
    assert abs(sum(plan["allocation"].values()) - 100.0) < 0.2
    for leg in plan["legs"]:
        if leg["target_pct"] > 0:
            assert leg["instrument"] is not None, leg["bucket"]
            assert leg["instrument"]["symbol"] in SEED
            assert leg["evidence"]["close"] > 0
    # money split adds back up to the inputs (within rounding).
    assert abs(sum(l["lump_amount"] for l in plan["legs"]) - 100000) < 200
    assert abs(sum(l["monthly_amount"] for l in plan["legs"]) - 10000) < 50


def test_projection_grows_and_is_labelled(tmp_path):
    db = tmp_path / "t.db"
    with session(db) as conn:
        _seed(conn)
        plan = build_plan(conn, GoalInput(lump_sum=100000, monthly=10000,
                                          horizon_years=20, risk="aggressive"))
    proj = plan["projection"]
    r = proj["corpus_range"]
    assert r["low"] <= r["expected"] <= r["high"]
    assert r["expected"] > proj["total_invested"]  # compounding beats contributions
    assert "not guaranteed" in proj["basis"].lower()


def test_satellites_present_for_long_horizon_but_not_short(tmp_path):
    with session(tmp_path / "a.db") as conn:
        _seed(conn)
        long_plan = build_plan(conn, GoalInput(monthly=5000, horizon_years=15,
                                               risk="aggressive"))
    assert len(long_plan["satellites"]) > 0
    assert all("reasons" in s and s["reasons"] for s in long_plan["satellites"])

    with session(tmp_path / "b.db") as conn:
        _seed(conn)
        short_plan = build_plan(conn, GoalInput(monthly=5000, horizon_years=2,
                                                risk="conservative"))
    assert short_plan["satellites"] == []


def test_constraints_no_international_and_largecap_only(tmp_path):
    with session(tmp_path / "a.db") as conn:
        _seed(conn)
        p = build_plan(conn, GoalInput(monthly=5000, horizon_years=15,
                                       risk="aggressive",
                                       constraints=["India only"]))
    assert p["allocation"]["equity_intl"] == 0.0

    with session(tmp_path / "b.db") as conn:
        _seed(conn)
        p2 = build_plan(conn, GoalInput(monthly=5000, horizon_years=15,
                                        risk="aggressive",
                                        constraints=["large cap only"]))
    assert p2["allocation"]["equity_mid"] == 0.0
    assert p2["allocation"]["equity_small"] == 0.0
    assert p2["satellites"] == []  # large-cap-only skips single-stock ideas


def test_theme_exclusion_drops_a_stock_from_satellites(tmp_path):
    with session(tmp_path / "t.db") as conn:
        _seed(conn)
        p = build_plan(conn, GoalInput(monthly=5000, horizon_years=15,
                                       risk="aggressive",
                                       constraints=["no tobacco"]))
    syms = {s["symbol"] for s in p["satellites"]}
    assert "ITC" not in syms


def test_template_narrative_uses_plan_facts(tmp_path):
    with session(tmp_path / "t.db") as conn:
        _seed(conn)
        plan = build_plan(conn, GoalInput(lump_sum=200000, monthly=25000,
                                          horizon_years=15, risk="aggressive"))
    text = template_narrative(plan)
    assert "NIFTYBEES" in text
    assert "educational" in text.lower()
    assert "15-year" in text


# --------------------------------------------------------------------------- #
# API
# --------------------------------------------------------------------------- #
def test_api_flow(tmp_path, monkeypatch):
    # Point the whole app at an isolated DB and seed it.
    import app.config as config
    db = tmp_path / "api.db"
    monkeypatch.setattr(config, "DB_PATH", db)
    with session(db) as conn:
        _seed(conn)

    from fastapi.testclient import TestClient
    from app.main import app

    client = TestClient(app)
    assert client.get("/health").json()["status"] == "ok"

    q = client.get("/advisor/questions").json()
    assert any(f["id"] == "horizon_years" for f in q["fields"])

    status = client.get("/scan/status").json()
    assert status["universe_size"] >= len(SEED)

    body = {"lump_sum": 150000, "monthly": 20000, "horizon_years": 12,
            "goal": "retirement", "risk": "moderate", "age": 35}
    plan = client.post("/advisor/plan", json=body).json()
    assert plan["legs"] and plan["allocation"]
    assert "narrative" in plan and plan["narrative"]["text"]
    assert plan["disclaimer"]


def test_scan_universe_empty_db(tmp_path):
    with session(tmp_path / "empty.db") as conn:
        s = scan_universe(conn)
    assert s["as_of"] is None
    assert s["universe_size"] == 0
