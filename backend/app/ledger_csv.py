"""A group's whole ledger as one CSV table, for Excel, Google Sheets or LibreOffice.

One row per expense or payment, oldest first, and one column per member with their share:

    Date,Type,Description,Paid by,Amount,Share of Aman,Share of Riya
    2026-12-19,Expense,Canteen dinner,Aman,300.00,150.00,150.00
    2026-12-20,Payment,Riya paid Aman,Riya,150.00,150.00,0.00

A payment counts as money spent on the person who received it, just as in the balances. So anyone
can check a balance in the spreadsheet: everything a person paid, minus the sum of their column.
"""

import csv
import io
from collections import Counter
from collections.abc import Sequence
from datetime import datetime, timedelta, timezone

from app.models import Expense, Settlement, User
from app.schemas import as_utc

INDIA = timezone(timedelta(hours=5, minutes=30))  # never changes: India has no summer time


def ledger_csv(
    members: Sequence[User], expenses: Sequence[Expense], payments: Sequence[Settlement]
) -> str:
    names = _column_names(members)
    rows: list[tuple[datetime, list[str]]] = []
    for expense in expenses:
        shares = {split.user_id: split.share_paise for split in expense.splits}
        rows.append(
            _row(
                expense.created_at,
                "Expense",
                expense.description,
                names[expense.paid_by_id],
                expense.amount_paise,
                [shares.get(member.id, 0) for member in members],
            )
        )
    for payment in payments:
        payer, receiver = names[payment.from_user_id], names[payment.to_user_id]
        rows.append(
            _row(
                payment.created_at,
                "Payment",
                f"{payer} paid {receiver}",
                payer,
                payment.amount_paise,
                [payment.amount_paise * (member.id == payment.to_user_id) for member in members],
            )
        )
    rows.sort(key=lambda row: row[0])

    file = io.StringIO()
    writer = csv.writer(file)  # puts quotes around text that contains a comma, a quote or a newline
    header = ["Date", "Type", "Description", "Paid by", "Amount"]
    writer.writerow(header + [f"Share of {names[member.id]}" for member in members])
    writer.writerows(cells for _, cells in rows)
    # Excel only reads the file as UTF-8 (needed for हिन्दी) if it starts with this invisible mark.
    return "\ufeff" + file.getvalue()


def _row(
    when: datetime, kind: str, description: str, payer: str, amount: int, shares: list[int]
) -> tuple[datetime, list[str]]:
    """The moment, for sorting, and the cells."""
    moment = as_utc(when)
    date = moment.astimezone(INDIA).date().isoformat()
    text = [date, kind, _harmless(description), _harmless(payer)]
    return moment, text + [_rupees(paise) for paise in [amount, *shares]]


def _column_names(members: Sequence[User]) -> dict[int, str]:
    """Names by user id. Two people with the same name also get their email."""
    count = Counter(member.name for member in members)
    return {
        member.id: member.name if count[member.name] == 1 else f"{member.name} ({member.email})"
        for member in members
    }


def _harmless(text: str) -> str:
    """Spreadsheets run a cell that starts with = + - or @ as a formula, even one from a CSV.

    An expense called =HYPERLINK("http://...") could then trick whoever opens the file. A quote mark
    in front turns it into plain text.
    """
    return f"'{text}" if text.startswith(("=", "+", "-", "@", "\t", "\r")) else text


def _rupees(paise: int) -> str:
    """12345 -> "123.45". No ₹ and no commas, so that spreadsheets see a number."""
    return f"{paise // 100}.{paise % 100:02d}"
