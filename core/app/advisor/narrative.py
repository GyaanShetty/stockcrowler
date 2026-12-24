"""Turn the engine's structured plan into a plain-English write-up.

If a Claude API key is in the keychain we let the model phrase it — but it is
fed ONLY the facts the engine produced (wrapped as untrusted-safe data) and told
to add no numbers of its own. With no key we fall back to a template that reads
naturally and uses the exact same facts. Either way, the engine's figures are
the source of truth.
"""
from __future__ import annotations

from typing import Any

SYSTEM = (
    "You are a careful personal-finance explainer for an Indian retail investor. "
    "You are given a pre-computed investment plan as JSON facts. Write a short, "
    "direct, plain-English walk-through of the plan: why this split suits the "
    "stated goals, what each sleeve does, and the honest risks. "
    "RULES: use only numbers present in the facts — never invent returns, prices "
    "or percentages. Do not promise outcomes. Keep it under 250 words. End with a "
    "one-line reminder that this is educational, not SEBI-registered advice."
)


def _rupees(x: float | int | None) -> str:
    if not x:
        return "₹0"
    x = float(x)
    if x >= 1e7:
        return f"₹{x / 1e7:.2f} cr"
    if x >= 1e5:
        return f"₹{x / 1e5:.2f} L"
    return f"₹{x:,.0f}"


def template_narrative(plan: dict[str, Any]) -> str:
    g = plan["goal"]
    proj = plan["projection"]
    lines: list[str] = []
    horizon = g["horizon_years"]
    lines.append(
        f"Over your {horizon:g}-year horizon with your {g['risk']} risk appetite, "
        f"this plan puts roughly {_equity_pct(plan):.0f}% in equity and the rest in "
        f"debt, gold and cash — a split chosen to match that horizon and risk."
    )
    legs = [l for l in plan["legs"] if l["target_pct"] > 0]
    core = ", ".join(
        f"{l['target_pct']:.0f}% {l['label'].lower()}"
        + (f" via {l['instrument']['symbol']}" if l.get("instrument") else "")
        for l in legs
    )
    lines.append(f"The core: {core}.")

    if g["monthly"]:
        lines.append(
            f"You invest {_rupees(g['monthly'])}/month"
            + (f" plus {_rupees(g['lump_sum'])} now" if g["lump_sum"] else "")
            + f". Over {horizon:g} years that's {_rupees(proj['total_invested'])} "
            f"of your own money."
        )
    elif g["lump_sum"]:
        lines.append(f"You deploy {_rupees(g['lump_sum'])} now as a lump sum.")

    cr = proj["corpus_range"]
    lines.append(
        f"At an assumed {proj['expected_return_pct']:.1f}% blended return it could "
        f"grow to about {_rupees(cr['expected'])} — illustratively between "
        f"{_rupees(cr['low'])} and {_rupees(cr['high'])}. Not a promise; markets "
        f"swing and the low end can be lower."
    )

    if plan["satellites"]:
        syms = ", ".join(s["symbol"] for s in plan["satellites"])
        lines.append(
            f"If you want to pick individual stocks with a small satellite slice, "
            f"the most-traded names flagged today were {syms} — research these "
            f"yourself; they are ideas, not calls."
        )
    if plan.get("buffer_warning"):
        lines.append(plan["buffer_warning"])
    lines.append("This is an educational tool, not SEBI-registered advice.")
    return "\n\n".join(lines)


def _equity_pct(plan: dict[str, Any]) -> float:
    a = plan["allocation"]
    return sum(a.get(b, 0.0) for b in
               ("equity_large", "equity_mid", "equity_small", "equity_intl"))


def generate_narrative(plan: dict[str, Any]) -> dict[str, Any]:
    """Return {text, model}. Falls back to the template if no LLM is usable."""
    import json

    from app.llm import get_llm, wrap_untrusted

    try:
        llm = get_llm()
        facts = wrap_untrusted(json.dumps(plan, default=str))
        res = llm.generate(SYSTEM, facts, max_tokens=700)
        text = (res.text or "").strip()
        if text:
            return {"text": text, "model": res.model, "source": "llm"}
    except Exception:
        # No key / network / provider issue -> deterministic template.
        pass
    return {"text": template_narrative(plan), "model": "template", "source": "template"}
