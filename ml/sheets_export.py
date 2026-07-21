"""Phase 1 (part 2) — export the collected Pokemon table to a Google Sheet.

This writes the flat feature table (one row per Pokemon) to a Google Sheet for
human review. It is optional and NOT required to run the app.

Security (see AGENTS.md / docs/PLAN.md):
  - The service-account key must live OUTSIDE this repo. `.env` only stores the
    path to it via GOOGLE_SHEETS_CREDENTIALS_PATH.
  - The service account should have edit access to the one target sheet only.
  - If the key path is unset, missing, unreadable, or inside the repo, this
    script prints a clear message and STOPS without doing anything.

Required in `.env` at the repo root:
  GOOGLE_SHEETS_CREDENTIALS_PATH=/absolute/path/outside/repo/service-account.json
  GOOGLE_SHEET_ID=<the target spreadsheet id from its URL>
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from dotenv import dotenv_values

REPO_ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = REPO_ROOT / ".env"
POKEMON_FILE = Path(__file__).parent / "data" / "pokemon.json"

COLUMNS = [
    "id", "name", "type_primary", "type_secondary", "abilities",
    "height", "weight", "generation",
    "hp", "attack", "defense", "sp_attack", "sp_defense", "speed", "bst",
]


class Halt(Exception):
    """Raised to stop cleanly with a user-facing message."""


def _fail(msg: str) -> "Halt":
    return Halt(msg)


def load_config() -> tuple[Path, str]:
    """Read and validate .env; return (key_path, sheet_id) or raise Halt."""
    env = dotenv_values(ENV_FILE) if ENV_FILE.exists() else {}

    key_raw = env.get("GOOGLE_SHEETS_CREDENTIALS_PATH")
    if not key_raw:
        raise _fail(
            "GOOGLE_SHEETS_CREDENTIALS_PATH is not set.\n"
            f"Create {ENV_FILE} with:\n"
            "  GOOGLE_SHEETS_CREDENTIALS_PATH=/absolute/path/outside/repo/key.json\n"
            "  GOOGLE_SHEET_ID=<target spreadsheet id>\n"
            "The key file must live OUTSIDE this repo (e.g. ~/secrets/)."
        )

    key_path = Path(key_raw).expanduser().resolve()

    # Security: the key must not live inside the repo.
    if REPO_ROOT in key_path.parents or key_path == REPO_ROOT:
        raise _fail(
            f"Refusing to use a key inside the repo: {key_path}\n"
            "Move the service-account key OUTSIDE the repo (e.g. ~/secrets/) and "
            "point GOOGLE_SHEETS_CREDENTIALS_PATH at it. This repo is public."
        )

    if not key_path.exists():
        raise _fail(f"Service-account key not found at: {key_path}")
    try:
        key_path.read_text()
    except OSError as exc:
        raise _fail(f"Service-account key is not readable: {key_path} ({exc})")

    sheet_id = env.get("GOOGLE_SHEET_ID")
    if not sheet_id:
        raise _fail(
            "GOOGLE_SHEET_ID is not set in .env. Set it to the target spreadsheet "
            "id (the long string in the sheet's URL)."
        )

    return key_path, sheet_id


def build_rows() -> list[list]:
    pokemon = json.loads(POKEMON_FILE.read_text())
    rows = [COLUMNS]
    for p in pokemon:
        rows.append(
            [
                p["id"], p["name"], p["type_primary"], p["type_secondary"] or "",
                ", ".join(p["abilities"]), p["height"], p["weight"], p["generation"],
                p["hp"], p["attack"], p["defense"], p["sp_attack"], p["sp_defense"],
                p["speed"], p["bst"],
            ]
        )
    return rows


def export(key_path: Path, sheet_id: str) -> str:
    """Write the table to the sheet; return the sheet URL."""
    # Imported here so the clean-halt path doesn't require the google libraries.
    import gspread
    from google.oauth2.service_account import Credentials

    scopes = ["https://www.googleapis.com/auth/spreadsheets"]
    creds = Credentials.from_service_account_file(str(key_path), scopes=scopes)
    client = gspread.authorize(creds)

    spreadsheet = client.open_by_key(sheet_id)
    worksheet = spreadsheet.sheet1
    worksheet.clear()

    rows = build_rows()
    worksheet.update(rows, "A1")
    return spreadsheet.url


def main() -> int:
    try:
        key_path, sheet_id = load_config()
    except Halt as halt:
        print("Google Sheets export skipped.\n", file=sys.stderr)
        print(str(halt), file=sys.stderr)
        return 2

    try:
        url = export(key_path, sheet_id)
    except Exception as exc:  # noqa: BLE001 - surface any API/auth error clearly
        print(f"Google Sheets export failed: {exc}", file=sys.stderr)
        return 1

    print(f"Exported {len(build_rows()) - 1} Pokemon to {url}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
