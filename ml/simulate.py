"""Phase 2 — generate training labels by simulating battles.

For every unique Gen-1 pair (151 choose 2 = 11,325), simulate N battles under the
simplified damage model in docs/PLAN.md and record Pokemon A's win rate. That win
rate is the training label. The simulation is numpy-vectorized over the N axis:
each pair runs its N battles as parallel arrays stepped turn-by-turn.

Assumptions (see docs/PLAN.md for the full list and rationale):
  - N = 1000 sims per pair.
  - Damage = ((2*L/5 + 2) * P * atk/def)/50 + 2, L=50, P=60, then * type * crit *
    roll, floored, min 1 (the min-1 floor applies even to 0x immunities).
  - atk/def uses whichever of physical (Attack/Defense) or special
    (Sp.Atk/Sp.Def) yields more damage.
  - Dual-type attacker uses its most effective type (max multiplier).
  - HP pool = base HP stat * HP_SCALE (3).
  - Crit 1/24 -> 1.5x; damage roll uniform [0.85, 1.00].
  - Faster Speed acts first; ties random per sim.
  - Hard cap 100 turns; if neither faints, higher remaining HP% wins, exact tie
    scored 0.5.
"""

from __future__ import annotations

import csv
import itertools
import json
import time
from pathlib import Path

import numpy as np

from typechart import best_attacker_multiplier

DATA_DIR = Path(__file__).parent / "data"
POKEMON_FILE = DATA_DIR / "pokemon.json"
OUT_FILE = DATA_DIR / "battle_labels.csv"

# --- Simulation constants (docs/PLAN.md) ---
N_SIMS = 1000
LEVEL = 50
BASE_POWER = 60
HP_SCALE = 3
MAX_TURNS = 100
CRIT_CHANCE = 1 / 24
CRIT_MULT = 1.5
ROLL_LOW, ROLL_HIGH = 0.85, 1.00
SEED = 20260721

# Precomputed base-damage coefficient: (2*L/5 + 2) * P / 50.
_DMG_COEF = (2 * LEVEL / 5 + 2) * BASE_POWER / 50  # = 26.4 at L=50, P=60


def base_damage(atk_ratio: float) -> float:
    """Pre-type, pre-variance damage per hit for a given attack/defense ratio."""
    return _DMG_COEF * atk_ratio + 2.0


def attack_ratio(attacker: dict, defender: dict) -> float:
    """Best of physical or special attack/defense ratio for this attacker."""
    physical = attacker["attack"] / defender["defense"]
    special = attacker["sp_attack"] / defender["sp_defense"]
    return max(physical, special)


def types_of(p: dict) -> tuple[str, str | None]:
    return (p["type_primary"], p["type_secondary"])


def _hit_damage(base: float, mult: float, rng: np.random.Generator, n: int) -> np.ndarray:
    """Vectorized per-hit damage for n simultaneous sims: type * crit * roll, min 1."""
    roll = rng.uniform(ROLL_LOW, ROLL_HIGH, n)
    crit = np.where(rng.random(n) < CRIT_CHANCE, CRIT_MULT, 1.0)
    dmg = np.floor(base * mult * crit * roll)
    return np.maximum(dmg, 1.0)


def simulate_pair(a: dict, b: dict, rng: np.random.Generator, n: int = N_SIMS) -> float:
    """Return A's win rate over n simulated battles against B."""
    base_ab = base_damage(attack_ratio(a, b))
    base_ba = base_damage(attack_ratio(b, a))
    mult_a = best_attacker_multiplier(types_of(a), types_of(b))
    mult_b = best_attacker_multiplier(types_of(b), types_of(a))

    pool_a = a["hp"] * HP_SCALE
    pool_b = b["hp"] * HP_SCALE
    hp_a = np.full(n, float(pool_a))
    hp_b = np.full(n, float(pool_b))

    # Who moves first each round (constant per sim). Ties broken randomly per sim.
    if a["speed"] > b["speed"]:
        a_first = np.ones(n, dtype=bool)
    elif a["speed"] < b["speed"]:
        a_first = np.zeros(n, dtype=bool)
    else:
        a_first = rng.random(n) < 0.5

    for _ in range(MAX_TURNS):
        active = (hp_a > 0) & (hp_b > 0)
        if not active.any():
            break

        # Fast slot: the faster Pokemon attacks.
        fast_hits_b = a_first & active          # A is fast -> B takes damage
        fast_hits_a = (~a_first) & active        # B is fast -> A takes damage
        hp_b -= np.where(fast_hits_b, _hit_damage(base_ab, mult_a, rng, n), 0.0)
        hp_a -= np.where(fast_hits_a, _hit_damage(base_ba, mult_b, rng, n), 0.0)

        # Slow slot: only if both still standing after the fast slot.
        active2 = active & (hp_a > 0) & (hp_b > 0)
        slow_hits_a = a_first & active2          # B (slow) attacks A
        slow_hits_b = (~a_first) & active2       # A (slow) attacks B
        hp_a -= np.where(slow_hits_a, _hit_damage(base_ba, mult_b, rng, n), 0.0)
        hp_b -= np.where(slow_hits_b, _hit_damage(base_ab, mult_a, rng, n), 0.0)

    # Score each sim: 1.0 A win, 0.0 B win, 0.5 draw.
    a_fainted = hp_a <= 0
    b_fainted = hp_b <= 0
    score = np.full(n, 0.5)
    score[b_fainted & ~a_fainted] = 1.0
    score[a_fainted & ~b_fainted] = 0.0
    # Neither fainted (hit the turn cap): higher remaining HP% wins.
    both_alive = ~a_fainted & ~b_fainted
    pct_a = hp_a / pool_a
    pct_b = hp_b / pool_b
    score[both_alive & (pct_a > pct_b)] = 1.0
    score[both_alive & (pct_a < pct_b)] = 0.0
    # both_alive with equal pct stays 0.5.

    return float(score.mean())


def main() -> int:
    pokemon = json.loads(POKEMON_FILE.read_text())
    by_id = {p["id"]: p for p in pokemon}
    ids = sorted(by_id)
    rng = np.random.default_rng(SEED)

    pairs = list(itertools.combinations(ids, 2))
    print(f"Simulating {len(pairs)} pairs x {N_SIMS} battles each...")

    start = time.perf_counter()
    rows = []
    for i, (id_a, id_b) in enumerate(pairs, 1):
        win_rate_a = simulate_pair(by_id[id_a], by_id[id_b], rng)
        rows.append((id_a, id_b, round(win_rate_a, 4)))
        if i % 2000 == 0:
            print(f"  {i}/{len(pairs)} pairs...")
    elapsed = time.perf_counter() - start

    with OUT_FILE.open("w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["id_a", "id_b", "win_rate_a"])
        writer.writerows(rows)

    print(f"\nDone in {elapsed:.1f}s -> {OUT_FILE.relative_to(Path.cwd())} ({len(rows)} rows)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
