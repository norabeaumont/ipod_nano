"""Phase 3 (part 3) — build the app's SQLite lookup table.

Writes the per-Pokemon feature table into a local SQLite file so the backend can
look up two chosen Pokemon and build the 9-feature vector at prediction time.
This is the app's runtime data store (not a live mirror of the Google Sheet).

The DB file is gitignored; the app can regenerate it on first run by calling
build_db(). Safe to re-run — it recreates the table from scratch.
"""

from __future__ import annotations

import json
import sqlite3
from pathlib import Path

DATA_DIR = Path(__file__).parent / "data"
POKEMON_FILE = DATA_DIR / "pokemon.json"
DB_FILE = DATA_DIR / "pokemon.db"

COLUMNS = [
    "id", "name", "type_primary", "type_secondary",
    "hp", "attack", "defense", "sp_attack", "sp_defense", "speed", "bst",
]


def build_db(db_path: Path = DB_FILE) -> int:
    """(Re)create the pokemon table from pokemon.json. Returns the row count."""
    pokemon = json.loads(POKEMON_FILE.read_text())

    con = sqlite3.connect(db_path)
    try:
        con.execute("DROP TABLE IF EXISTS pokemon")
        con.execute(
            """
            CREATE TABLE pokemon (
                id INTEGER PRIMARY KEY,
                name TEXT NOT NULL UNIQUE,
                type_primary TEXT NOT NULL,
                type_secondary TEXT,
                hp INTEGER NOT NULL,
                attack INTEGER NOT NULL,
                defense INTEGER NOT NULL,
                sp_attack INTEGER NOT NULL,
                sp_defense INTEGER NOT NULL,
                speed INTEGER NOT NULL,
                bst INTEGER NOT NULL
            )
            """
        )
        con.executemany(
            f"INSERT INTO pokemon ({','.join(COLUMNS)}) "
            f"VALUES ({','.join('?' for _ in COLUMNS)})",
            [tuple(p[c] for c in COLUMNS) for p in pokemon],
        )
        con.commit()
        (count,) = con.execute("SELECT COUNT(*) FROM pokemon").fetchone()
    finally:
        con.close()
    return count


def main() -> int:
    count = build_db()
    print(f"Built {DB_FILE.relative_to(Path.cwd())} with {count} Pokemon.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
