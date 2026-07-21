"""Phase 3 (part 1) — feature engineering.

Builds the model's 9-feature input vector for an ordered pair (A vs B), per
docs/PLAN.md:

  hp_diff, atk_diff, def_diff, spatk_diff, spdef_diff, speed_diff,
  type_mult_a_vs_b, type_mult_b_vs_a, bst_diff

All stat features are A - B differences. The two type multipliers use the
best-attacker-type rule (the same effective type the simulation used), so the
features are consistent with how the labels were generated.
"""

from __future__ import annotations

import csv
import json
from pathlib import Path

from typechart import best_attacker_multiplier

DATA_DIR = Path(__file__).parent / "data"
POKEMON_FILE = DATA_DIR / "pokemon.json"
LABELS_FILE = DATA_DIR / "battle_labels.csv"

FEATURE_NAMES = [
    "hp_diff", "atk_diff", "def_diff", "spatk_diff", "spdef_diff", "speed_diff",
    "type_mult_a_vs_b", "type_mult_b_vs_a", "bst_diff",
]

_STATS = ["hp", "attack", "defense", "sp_attack", "sp_defense", "speed"]


def load_pokemon() -> dict[int, dict]:
    return {p["id"]: p for p in json.loads(POKEMON_FILE.read_text())}


def load_labels() -> list[tuple[int, int, float]]:
    """Return (id_a, id_b, win_rate_a) rows as stored (id_a < id_b)."""
    rows = []
    with LABELS_FILE.open() as f:
        for r in csv.DictReader(f):
            rows.append((int(r["id_a"]), int(r["id_b"]), float(r["win_rate_a"])))
    return rows


def _types(p: dict) -> tuple[str, str | None]:
    return (p["type_primary"], p["type_secondary"])


def feature_vector(a: dict, b: dict) -> list[float]:
    """The 9 features for the ordered matchup A vs B."""
    diffs = [a[s] - b[s] for s in _STATS]
    mult_ab = best_attacker_multiplier(_types(a), _types(b))
    mult_ba = best_attacker_multiplier(_types(b), _types(a))
    bst_diff = a["bst"] - b["bst"]
    return [*diffs, mult_ab, mult_ba, bst_diff]


def label_from_winrate(win_rate_a: float) -> int:
    """1 if A is the favourite (win rate > 0.5), else 0."""
    return int(win_rate_a > 0.5)
