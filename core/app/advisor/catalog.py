"""Reference catalog of liquid, broadly-diversified NSE instruments.

These are the building blocks of a core portfolio. We deliberately lean on
index ETFs for the core (low cost, diversified, no single-stock blow-up risk),
which is the responsible default for a retail long-horizon investor. Each entry
names the NSE symbol the engine will try to ground against the scanned price
universe; if a symbol is missing from the scan, the engine simply falls back to
the next candidate for that bucket, so the plan only ever cites instruments it
actually saw trading.

Buckets
-------
equity_large  broad large-cap India (Nifty 50 / Next 50)
equity_mid    mid-cap India (Nifty Midcap 150)
equity_small  small-cap India
equity_intl   international diversification (US tech / global)
debt          government / high-grade bonds
gold          gold (inflation / crisis hedge)
cash          liquid / overnight (parking + emergency buffer)
"""
from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Instrument:
    symbol: str  # NSE trading symbol (as it appears in the bhavcopy)
    name: str
    bucket: str
    kind: str  # "etf" | "stock"
    why: str
    tags: tuple[str, ...] = field(default_factory=tuple)


# Ordered by preference within each bucket: the engine takes the first few that
# are present in the scanned universe. Keeping 2-3 alternates per bucket means a
# plan still builds even if a provider delists or renames a symbol.
CATALOG: list[Instrument] = [
    # --- large cap core ---
    Instrument("NIFTYBEES", "Nippon Nifty 50 ETF", "equity_large", "etf",
               "Tracks the Nifty 50 — India's 50 largest companies. The single "
               "most liquid equity ETF on the exchange, so it's the default core "
               "holding.", ("index", "core", "largecap")),
    Instrument("SETFNIF50", "SBI Nifty 50 ETF", "equity_large", "etf",
               "Alternate Nifty 50 tracker.", ("index", "core", "largecap")),
    Instrument("HDFCNIFTY", "HDFC Nifty 50 ETF", "equity_large", "etf",
               "Alternate Nifty 50 tracker.", ("index", "core", "largecap")),
    Instrument("JUNIORBEES", "Nippon Nifty Next 50 ETF", "equity_large", "etf",
               "Nifty Next 50 — the companies just below the top 50, slightly "
               "higher growth and risk than the Nifty 50.", ("index", "largecap")),
    # --- mid cap (ordered by observed on-exchange liquidity) ---
    Instrument("MID150BEES", "Nippon Nifty Midcap 150 ETF", "equity_mid", "etf",
               "Nifty Midcap 150 — diversified mid-cap exposure for extra growth "
               "over a long horizon.", ("index", "midcap")),
    Instrument("MIDCAPETF", "Nifty Midcap 150 ETF (alt AMC)", "equity_mid", "etf",
               "Alternate mid-cap tracker.", ("index", "midcap")),
    # --- small cap ---
    Instrument("HDFCSML250", "HDFC Nifty Smallcap 250 ETF", "equity_small", "etf",
               "Nifty Smallcap 250 — highest growth potential, highest volatility; "
               "only a small slice, only for long horizons. The most liquid "
               "small-cap ETF in the scan.", ("index", "smallcap")),
    Instrument("SMALL250", "Nifty Smallcap 250 ETF (alt AMC)", "equity_small", "etf",
               "Alternate small-cap tracker.", ("index", "smallcap")),
    Instrument("MOSMALL250", "Motilal Oswal Nifty Smallcap 250 ETF", "equity_small", "etf",
               "Alternate small-cap tracker.", ("index", "smallcap")),
    # --- international ---
    Instrument("MON100", "Motilal Oswal Nasdaq 100 ETF", "equity_intl", "etf",
               "Nasdaq 100 — US large-cap tech, for diversification away from the "
               "Indian market.", ("international", "tech")),
    Instrument("MAFANG", "Mirae NYSE FANG+ ETF", "equity_intl", "etf",
               "Concentrated US mega-cap tech.", ("international", "tech")),
    # --- debt (ordered by observed liquidity) ---
    Instrument("LTGILTBEES", "Nippon Long-Term Gilt ETF", "debt", "etf",
               "Indian government bonds — the ballast that steadies the portfolio "
               "when equities fall. The most liquid gilt ETF in the scan.",
               ("gsec", "debt")),
    Instrument("GILT5YBEES", "Nippon Nifty 5yr Gilt ETF", "debt", "etf",
               "5-year government-bond tracker (shorter duration, steadier).",
               ("gsec", "debt")),
    Instrument("MOGSEC", "Motilal Oswal 5yr G-Sec ETF", "debt", "etf",
               "Alternate government-bond tracker.", ("gsec", "debt")),
    # --- gold ---
    Instrument("GOLDBEES", "Nippon Gold ETF", "gold", "etf",
               "Physical-gold-backed ETF — an inflation and crisis hedge that "
               "tends to zig when equities zag. The most liquid gold ETF in the "
               "scan.", ("gold", "hedge")),
    Instrument("GOLDETF", "Gold ETF (alt AMC)", "gold", "etf",
               "Alternate gold tracker.", ("gold", "hedge")),
    # --- cash / liquid ---
    Instrument("LIQUIDBEES", "Nippon Liquid ETF", "cash", "etf",
               "Overnight liquid fund — where the emergency buffer and "
               "yet-to-be-deployed cash sits, near-zero risk.", ("liquid", "cash")),
    Instrument("SBILIQETF", "SBI Liquid ETF", "cash", "etf",
               "Alternate liquid fund.", ("liquid", "cash")),
]


# Standard long-run (nominal, INR) return assumptions per bucket. These are
# planning assumptions used to show an illustrative range — NOT predictions.
# Sourced from long-run Indian asset-class history; conservative mid-points.
BUCKET_RETURN: dict[str, float] = {
    "equity_large": 0.11,
    "equity_mid": 0.125,
    "equity_small": 0.13,
    "equity_intl": 0.11,
    "debt": 0.07,
    "gold": 0.08,
    "cash": 0.055,
}

# Rough volatility (annual std-dev) per bucket, for the illustrative band width.
BUCKET_VOL: dict[str, float] = {
    "equity_large": 0.16,
    "equity_mid": 0.20,
    "equity_small": 0.24,
    "equity_intl": 0.18,
    "debt": 0.05,
    "gold": 0.14,
    "cash": 0.01,
}

BUCKET_LABEL: dict[str, str] = {
    "equity_large": "Large-cap equity",
    "equity_mid": "Mid-cap equity",
    "equity_small": "Small-cap equity",
    "equity_intl": "International equity",
    "debt": "Debt / government bonds",
    "gold": "Gold",
    "cash": "Cash / liquid",
}


def instruments_for(bucket: str) -> list[Instrument]:
    return [i for i in CATALOG if i.bucket == bucket]
