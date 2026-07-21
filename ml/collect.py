"""Phase 1 — collect Gen-1 Pokemon data from PokeAPI.

Pulls the 151 Generation-1 Pokemon (National Dex #1-151) from pokeapi.co:
base stats, primary/secondary type, abilities, height, weight, generation.
Raw API responses are cached under ml/data/cache/ so re-runs don't re-hit the
API. The cleaned flat table is written to ml/data/pokemon.json.

No auth required. See docs/PLAN.md for scope and feature decisions.
"""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import requests

POKEAPI = "https://pokeapi.co/api/v2/pokemon/{id}/"
GEN1_COUNT = 151

DATA_DIR = Path(__file__).parent / "data"
CACHE_DIR = DATA_DIR / "cache"
OUT_FILE = DATA_DIR / "pokemon.json"

# Map PokeAPI stat names to our short feature names.
STAT_NAMES = {
    "hp": "hp",
    "attack": "attack",
    "defense": "defense",
    "special-attack": "sp_attack",
    "special-defense": "sp_defense",
    "speed": "speed",
}


def fetch_raw(poke_id: int, session: requests.Session) -> dict:
    """Return the raw PokeAPI response for one Pokemon, using the cache if present."""
    cache_file = CACHE_DIR / f"{poke_id}.json"
    if cache_file.exists():
        return json.loads(cache_file.read_text())

    resp = session.get(POKEAPI.format(id=poke_id), timeout=15)
    resp.raise_for_status()
    data = resp.json()
    cache_file.write_text(json.dumps(data))
    # Be polite to the free API.
    time.sleep(0.2)
    return data


def clean(raw: dict) -> dict:
    """Reduce a raw PokeAPI record to the flat feature row we care about."""
    stats = {STAT_NAMES[s["stat"]["name"]]: s["base_stat"] for s in raw["stats"]}

    # types is a list of {slot, type:{name}}; slot 1 is primary, slot 2 secondary.
    types = sorted(raw["types"], key=lambda t: t["slot"])
    type_primary = types[0]["type"]["name"]
    type_secondary = types[1]["type"]["name"] if len(types) > 1 else None

    abilities = [a["ability"]["name"] for a in sorted(raw["abilities"], key=lambda a: a["slot"])]

    row = {
        "id": raw["id"],
        "name": raw["name"],
        "type_primary": type_primary,
        "type_secondary": type_secondary,
        "abilities": abilities,
        "height": raw["height"],
        "weight": raw["weight"],
        "generation": 1,
        **stats,
    }
    row["bst"] = sum(stats[k] for k in ("hp", "attack", "defense", "sp_attack", "sp_defense", "speed"))
    return row


def main() -> int:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)

    rows: list[dict] = []
    with requests.Session() as session:
        for poke_id in range(1, GEN1_COUNT + 1):
            try:
                raw = fetch_raw(poke_id, session)
            except requests.RequestException as exc:
                print(f"ERROR fetching Pokemon #{poke_id}: {exc}", file=sys.stderr)
                return 1
            rows.append(clean(raw))
            print(f"  #{poke_id:>3} {rows[-1]['name']}")

    OUT_FILE.write_text(json.dumps(rows, indent=2))
    print(f"\nCollected {len(rows)} Pokemon -> {OUT_FILE.relative_to(Path.cwd())}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
