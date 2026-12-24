"""Advisor: the single goals -> plan flow.

The user describes their plan in detail; the engine scans the stored universe
(tickers, prices, liquidity, news, NAVs) and produces a concrete, reasoned
investment plan. Every recommendation is grounded in a scanned data point and
in a transparent rule — nothing is a black box, and the plan carries a plain
"educational, not SEBI-registered advice" label.
"""
from __future__ import annotations

from app.advisor.engine import GoalInput, build_plan, target_allocation

__all__ = ["GoalInput", "build_plan", "target_allocation"]
