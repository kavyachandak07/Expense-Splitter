"""Safely remove local smoke-test rows from splitup.db.

Usage:
    python scripts/cleanup_smoke.py          # dry run (no changes)
    python scripts/cleanup_smoke.py --apply  # delete matched smoke-test rows
"""

import argparse
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.db import get_conn, get_db_path  # noqa: E402

SMOKE_USERNAMES = ("smoke_user", "smoke_user_2")
SMOKE_GROUP_IDS = (46,)


def _placeholders(items: list[int] | list[str]) -> str:
    return ",".join("?" for _ in items)


def main() -> int:
    parser = argparse.ArgumentParser(description="Remove SplitUp smoke-test rows safely.")
    parser.add_argument("--apply", action="store_true", help="Actually delete matched rows.")
    args = parser.parse_args()

    print(f"Database: {get_db_path()}")
    print(f"Mode: {'APPLY' if args.apply else 'DRY RUN'}")

    with get_conn() as conn:
        user_rows = conn.execute(
            f"SELECT id, username FROM users WHERE lower(username) IN ({_placeholders(list(SMOKE_USERNAMES))})",
            SMOKE_USERNAMES,
        ).fetchall()
        user_ids = [r["id"] for r in user_rows]

        group_ids: set[int] = set()
        if SMOKE_GROUP_IDS:
            for r in conn.execute(
                f"SELECT id FROM expense_groups WHERE id IN ({_placeholders(list(SMOKE_GROUP_IDS))})",
                SMOKE_GROUP_IDS,
            ).fetchall():
                group_ids.add(r["id"])
        if user_ids:
            for r in conn.execute(
                f"SELECT id FROM expense_groups WHERE created_by IN ({_placeholders(user_ids)})",
                user_ids,
            ).fetchall():
                group_ids.add(r["id"])
        group_id_list = sorted(group_ids)

        if not user_ids and not group_id_list:
            print("No smoke-test rows found.")
            return 0

        print(f"Matched smoke users: {[(r['id'], r['username']) for r in user_rows]}")
        print(f"Matched smoke group IDs: {group_id_list}")

        # Gather expense IDs inside matched groups or paid by matched users.
        expense_ids: set[int] = set()
        if group_id_list:
            for r in conn.execute(
                f"SELECT id FROM expenses WHERE group_id IN ({_placeholders(group_id_list)})",
                group_id_list,
            ).fetchall():
                expense_ids.add(r["id"])
        if user_ids:
            for r in conn.execute(
                f"SELECT id FROM expenses WHERE paid_by IN ({_placeholders(user_ids)})",
                user_ids,
            ).fetchall():
                expense_ids.add(r["id"])
        expense_id_list = sorted(expense_ids)

        def _count(sql: str, params: list[int]) -> int:
            return conn.execute(sql, params).fetchone()[0] if params else 0

        counts = {
            "splits": _count(
                f"SELECT COUNT(*) FROM splits WHERE expense_id IN ({_placeholders(expense_id_list)})",
                expense_id_list,
            ),
            "expenses": len(expense_id_list),
            "payments": _count(
                f"SELECT COUNT(*) FROM payments WHERE group_id IN ({_placeholders(group_id_list)})",
                group_id_list,
            ),
            "members": _count(
                f"SELECT COUNT(*) FROM members WHERE group_id IN ({_placeholders(group_id_list)})",
                group_id_list,
            ),
            "group_invites": _count(
                f"SELECT COUNT(*) FROM group_invites WHERE group_id IN ({_placeholders(group_id_list)})",
                group_id_list,
            ),
            "expense_groups": len(group_id_list),
            "users": len(user_ids),
        }
        print(f"Rows affected: {counts}")

        if not args.apply:
            print("Dry run complete. Re-run with --apply to delete these rows.")
            return 0

        # Delete in FK-safe order (works even on schemas without ON DELETE CASCADE).
        if expense_id_list:
            conn.execute(
                f"DELETE FROM splits WHERE expense_id IN ({_placeholders(expense_id_list)})",
                expense_id_list,
            )
            conn.execute(
                f"DELETE FROM expenses WHERE id IN ({_placeholders(expense_id_list)})",
                expense_id_list,
            )
        if user_ids:
            conn.execute(
                f"DELETE FROM splits WHERE user_id IN ({_placeholders(user_ids)})",
                user_ids,
            )
            conn.execute(
                f"DELETE FROM payments WHERE from_user IN ({_placeholders(user_ids)}) OR to_user IN ({_placeholders(user_ids)})",
                user_ids + user_ids,
            )
            conn.execute(
                f"DELETE FROM members WHERE user_id IN ({_placeholders(user_ids)})",
                user_ids,
            )
            conn.execute(
                f"DELETE FROM group_invites WHERE invited_by IN ({_placeholders(user_ids)}) OR invited_user_id IN ({_placeholders(user_ids)})",
                user_ids + user_ids,
            )
        if group_id_list:
            conn.execute(
                f"DELETE FROM payments WHERE group_id IN ({_placeholders(group_id_list)})",
                group_id_list,
            )
            conn.execute(
                f"DELETE FROM members WHERE group_id IN ({_placeholders(group_id_list)})",
                group_id_list,
            )
            conn.execute(
                f"DELETE FROM group_invites WHERE group_id IN ({_placeholders(group_id_list)})",
                group_id_list,
            )
            conn.execute(
                f"DELETE FROM expense_groups WHERE id IN ({_placeholders(group_id_list)})",
                group_id_list,
            )
        if user_ids:
            conn.execute(
                f"DELETE FROM users WHERE id IN ({_placeholders(user_ids)})",
                user_ids,
            )

        print("Smoke-test rows deleted successfully.")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
