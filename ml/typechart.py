"""Standard (modern) Pokemon type-effectiveness chart.

Provides the attacking multiplier of one type against one or two defending types.
Per docs/PLAN.md a dual-type *attacker* uses its most effective type, so this
module exposes the per-(attacking-type, defending-type) multiplier plus helpers
to combine defender types and to pick the attacker's best type.

Values follow the standard 18-type chart. Gen-1 Pokemon only use the first 15
types (no dark/steel/fairy), but the full chart is included for completeness.
"""

from __future__ import annotations

TYPES = [
    "normal", "fire", "water", "electric", "grass", "ice", "fighting", "poison",
    "ground", "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark",
    "steel", "fairy",
]

# Non-1.0 matchups only: {attacking_type: {defending_type: multiplier}}.
# Anything not listed defaults to 1.0.
_CHART: dict[str, dict[str, float]] = {
    "normal": {"rock": 0.5, "ghost": 0.0, "steel": 0.5},
    "fire": {"fire": 0.5, "water": 0.5, "grass": 2, "ice": 2, "bug": 2, "rock": 0.5,
             "dragon": 0.5, "steel": 2},
    "water": {"fire": 2, "water": 0.5, "grass": 0.5, "ground": 2, "rock": 2, "dragon": 0.5},
    "electric": {"water": 2, "electric": 0.5, "grass": 0.5, "ground": 0.0, "flying": 2,
                 "dragon": 0.5},
    "grass": {"fire": 0.5, "water": 2, "grass": 0.5, "poison": 0.5, "ground": 2,
              "flying": 0.5, "bug": 0.5, "rock": 2, "dragon": 0.5, "steel": 0.5},
    "ice": {"fire": 0.5, "water": 0.5, "grass": 2, "ice": 0.5, "ground": 2, "flying": 2,
            "dragon": 2, "steel": 0.5},
    "fighting": {"normal": 2, "ice": 2, "poison": 0.5, "flying": 0.5, "psychic": 0.5,
                 "bug": 0.5, "rock": 2, "ghost": 0.0, "dark": 2, "steel": 2, "fairy": 0.5},
    "poison": {"grass": 2, "poison": 0.5, "ground": 0.5, "rock": 0.5, "ghost": 0.5,
               "steel": 0.0, "fairy": 2},
    "ground": {"fire": 2, "electric": 2, "grass": 0.5, "poison": 2, "flying": 0.0,
               "bug": 0.5, "rock": 2, "steel": 2},
    "flying": {"electric": 0.5, "grass": 2, "fighting": 2, "bug": 2, "rock": 0.5,
               "steel": 0.5},
    "psychic": {"fighting": 2, "poison": 2, "psychic": 0.5, "dark": 0.0, "steel": 0.5},
    "bug": {"fire": 0.5, "grass": 2, "fighting": 0.5, "poison": 0.5, "flying": 0.5,
            "psychic": 2, "ghost": 0.5, "dark": 2, "steel": 0.5, "fairy": 0.5},
    "rock": {"fire": 2, "ice": 2, "fighting": 0.5, "ground": 0.5, "flying": 2, "bug": 2,
             "steel": 0.5},
    "ghost": {"normal": 0.0, "psychic": 2, "ghost": 2, "dark": 0.5},
    "dragon": {"dragon": 2, "steel": 0.5, "fairy": 0.0},
    "dark": {"fighting": 0.5, "psychic": 2, "ghost": 2, "dark": 0.5, "fairy": 0.5},
    "steel": {"fire": 0.5, "water": 0.5, "electric": 0.5, "ice": 2, "rock": 2,
              "steel": 0.5, "fairy": 2},
    "fairy": {"fire": 0.5, "fighting": 2, "poison": 0.5, "dragon": 2, "dark": 2,
              "steel": 0.5},
}


def multiplier(attacking_type: str, defending_types: tuple[str, str | None]) -> float:
    """Effectiveness of one attacking type against a defender's 1 or 2 types.

    The defender's two types multiply together (e.g. 2x * 2x = 4x, 2x * 0.5x = 1x,
    anything * 0x = 0x).
    """
    row = _CHART.get(attacking_type, {})
    result = 1.0
    for d in defending_types:
        if d is not None:
            result *= row.get(d, 1.0)
    return result


def best_attacker_multiplier(
    attacker_types: tuple[str, str | None],
    defender_types: tuple[str, str | None],
) -> float:
    """Best (max) effectiveness the attacker can get, choosing its most effective type.

    Per docs/PLAN.md, a dual-type attacker uses whichever of its types is more
    effective against the defender (approximates a player picking their best move).
    """
    options = [multiplier(a, defender_types) for a in attacker_types if a is not None]
    return max(options)
