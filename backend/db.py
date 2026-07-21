"""SQLite access for the app's Pokemon lookup table.

The database is the app's runtime data store (see docs/PLAN.md). It is created
automatically on first run from ml/data/pokemon.json if it doesn't exist, so a
fresh checkout works without a manual build step. The .db file is gitignored.
"""

from __future__ import annotations

import sqlite3
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
ML_DIR = REPO_ROOT / "ml"
DB_PATH = ML_DIR / "data" / "pokemon.db"

# ml/ holds build_db.py; add it to the import path so we can rebuild on demand.
sys.path.insert(0, str(ML_DIR))


def ensure_db() -> None:
    """Create the SQLite DB from pokemon.json if it isn't there yet."""
    if not DB_PATH.exists():
        import build_db  # noqa: WPS433 (local import; ml/ is on sys.path)

        build_db.build_db(DB_PATH)


def _connect() -> sqlite3.Connection:
    ensure_db()
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    return con


def list_pokemon() -> list[dict]:
    """All Pokemon (id, name, types) for the picker, ordered by dex number."""
    with _connect() as con:
        rows = con.execute(
            "SELECT id, name, type_primary, type_secondary FROM pokemon ORDER BY id"
        ).fetchall()
    return [dict(r) for r in rows]


def get_pokemon(key: str | int) -> dict | None:
    """Look up one Pokemon by numeric id or by name (case-insensitive)."""
    with _connect() as con:
        if isinstance(key, int) or (isinstance(key, str) and key.isdigit()):
            row = con.execute("SELECT * FROM pokemon WHERE id = ?", (int(key),)).fetchone()
        else:
            row = con.execute(
                "SELECT * FROM pokemon WHERE name = ?", (str(key).lower(),)
            ).fetchone()
    return dict(row) if row else None
