"""Sanity checks on the simulated battle labels — not a test suite, just a
quick human-readable look at a few known matchups and aggregate stats.
"""

from __future__ import annotations

import csv
import json
from pathlib import Path

DATA = Path(__file__).parent / "data"
pokemon = {p["id"]: p for p in json.loads((DATA / "pokemon.json").read_text())}
name_to_id = {p["name"]: pid for pid, p in pokemon.items()}

labels: dict[tuple[int, int], float] = {}
with (DATA / "battle_labels.csv").open() as f:
    for row in csv.DictReader(f):
        labels[(int(row["id_a"]), int(row["id_b"]))] = float(row["win_rate_a"])


def win_rate(name_a: str, name_b: str) -> float:
    """A's win rate vs B, respecting the id_a<id_b storage order."""
    ia, ib = name_to_id[name_a], name_to_id[name_b]
    if ia < ib:
        return labels[(ia, ib)]
    return 1.0 - labels[(ib, ia)]


CHECKS = [
    ("mewtwo", "caterpie", "legendary vs weakest -> ~1.0"),
    ("caterpie", "mewtwo", "weakest vs legendary -> ~0.0"),
    ("charizard", "venusaur", "fire/flying vs grass/poison -> fire favored"),
    ("golem", "pikachu", "ground (immune to electric) vs electric -> golem"),
    ("snorlax", "gengar", "normal (0x vs ghost) attacker -> hindered"),
    ("dragonite", "dragonair", "evolved vs pre-evolution -> dragonite"),
    ("machamp", "machamp", "n/a (same species, not simulated)"),
]

print("Selected matchups (A's win rate vs B):")
for a, b, note in CHECKS:
    if a == b:
        continue
    print(f"  {a:>10} vs {b:<10} {win_rate(a, b):.3f}   # {note}")

vals = list(labels.values())
print(f"\nAggregate over {len(vals)} pairs:")
print(f"  mean win_rate_a: {sum(vals)/len(vals):.3f}  (expect ~0.5 by symmetry of ordering)")
print(f"  min: {min(vals):.3f}   max: {max(vals):.3f}")
decisive = sum(1 for v in vals if v > 0.95 or v < 0.05)
draws = sum(1 for v in vals if abs(v - 0.5) < 0.02)
print(f"  decisive (>0.95 or <0.05): {decisive}   near-coinflip (0.48-0.52): {draws}")
