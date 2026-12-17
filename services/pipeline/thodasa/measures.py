"""Real-world measures and Keeper-added answer choices. Mirror of apps/web/src/engine/measures.ts.

Both run the same cases from contracts/measures-vectors.json. Sizes are DEFAULTS: 1 tbsp = 15 ml and 1 tsp = 5 ml are
the metric spoons; a katori is not standardised, so 0.15 L is a typical guess the Keeper overrides with her own.
"""
from __future__ import annotations

DEFAULT_KATORI_L = 0.15
KATORI_RANGE_L = (0.05, 0.5)
SPOON_ML = {"tbsp": 15, "tsp": 5}
CUSTOM_UNITS = ("tbsp", "tsp", "katori", "ml", "L")
MAX_RUNGS = 8
MAX_LITRES = 5.0


def valid_katori(litres: float) -> bool:
    return KATORI_RANGE_L[0] <= litres <= KATORI_RANGE_L[1]


def to_liters(value: float, unit: str, katori_l: float = DEFAULT_KATORI_L) -> float | None:
    """Litres, or None when the unit is not a volume (a bare pinch or handful has no size)."""
    if unit in SPOON_ML:
        return value * SPOON_ML[unit] / 1000
    if unit == "katori":
        return value * katori_l
    if unit == "ml":
        return value / 1000
    if unit == "L":
        return float(value)
    return None


def _trim(n: float, digits: int) -> str:
    text = f"{round(n, digits):.{digits}f}".rstrip("0").rstrip(".")
    return text or "0"


def add_rung(ladder: list[dict], value: float, unit: str, katori_l: float = DEFAULT_KATORI_L) -> tuple[list[dict], dict]:
    """Return (new ladder, new rung). Raises ValueError with a sentence a person can read.

    Existing ids never change (guesses refer to them). The new rung takes the next free id and is placed by real volume,
    so 'one step away' still means the neighbouring amount.
    """
    if unit not in CUSTOM_UNITS:
        raise ValueError("Choose tbsp, tsp, katori, ml or L.")
    if not isinstance(value, (int, float)) or value != value or value <= 0 or value == float("inf"):
        raise ValueError("Enter an amount greater than zero.")
    if abs(value * 100 - round(value * 100)) > 1e-6:
        raise ValueError("Use at most two decimal places.")
    if len(ladder) >= MAX_RUNGS:
        raise ValueError(f"A round can have at most {MAX_RUNGS} choices.")
    litres = to_liters(value, unit, katori_l)
    if litres is None or litres > MAX_LITRES:
        raise ValueError(f"That is more than {MAX_LITRES:g} L. Check the number and unit.")
    for r in ladder:
        other = to_liters(r["value"], r["unit"], katori_l)
        if other is not None and abs(other - litres) < 1e-7:
            raise ValueError(f"{r['label']} is already a choice.")
    next_id = f"r{max([0] + [int(r['id'][1:]) for r in ladder if r['id'][1:].isdigit()]) + 1}"
    rung = {"id": next_id, "label": f"{_trim(value, 2)} {unit}", "value": value, "unit": unit, "custom": True}
    at = next((i for i, r in enumerate(ladder) if (to_liters(r["value"], r["unit"], katori_l) or float("inf")) > litres), None)
    out = ladder + [rung] if at is None else ladder[:at] + [rung] + ladder[at:]
    return out, rung
