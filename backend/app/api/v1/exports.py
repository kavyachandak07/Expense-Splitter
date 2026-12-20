from __future__ import annotations

import csv
import io
import re
from collections import defaultdict
from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Response
from fpdf import FPDF
from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.balances import build_group_settle_up_plan, get_overall_balances
from app.core.auth import AuthenticatedUser, get_current_user
from app.core.money import format_inr
from app.db.models import (
    Expense,
    ExpensePayer,
    ExpenseSplit,
    Group,
    Profile,
    Settlement,
)
from app.db.session import get_db
from app.domain.expenses import IST_TZ, as_utc

group_exports_router = APIRouter(prefix="/groups", tags=["exports"])
me_exports_router = APIRouter(prefix="/me", tags=["exports"])


def _safe_filename(raw: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9_-]+", "-", raw.strip().lower()).strip("-")
    return slug or "splitit-export"


def _csv_cell(value: object) -> str:
    """Guard exported spreadsheet cells against CSV formula injection."""
    text = str(value)
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + text
    return text


def _pdf_text(text: str) -> str:
    """Normalize text for built-in Helvetica PDF core font."""
    replaced = (
        text.replace("₹", "INR ")
        .replace("\u2019", "'")
        .replace("\u2018", "'")
        .replace("\u201c", '"')
        .replace("\u201d", '"')
        .replace("\u2014", "-")
        .replace("\u2013", "-")
    )
    return replaced.encode("latin-1", "replace").decode("latin-1")


def _fmt_ist(dt: datetime) -> str:
    return as_utc(dt).astimezone(IST_TZ).strftime("%d %b %Y %I:%M %p IST")


async def _load_group_ledger_rows(
    db: AsyncSession,
    *,
    group_id: UUID,
) -> tuple[
    list[Expense],
    list[Settlement],
    dict[UUID, list[tuple[str, int]]],
    dict[UUID, list[tuple[str, int]]],
    dict[UUID, Profile],
]:
    expenses = list(
        (
            await db.scalars(
                select(Expense)
                .where(Expense.group_id == group_id, Expense.deleted_at.is_(None))
                .order_by(Expense.occurred_at.desc(), Expense.id.desc())
            )
        ).all()
    )
    settlements = list(
        (
            await db.scalars(
                select(Settlement)
                .where(Settlement.group_id == group_id, Settlement.deleted_at.is_(None))
                .order_by(Settlement.settled_at.desc(), Settlement.id.desc())
            )
        ).all()
    )

    exp_ids = [e.id for e in expenses]
    payers_raw = (
        list(
            (
                await db.scalars(
                    select(ExpensePayer).where(
                        ExpensePayer.expense_id.in_(exp_ids),
                        ExpensePayer.deleted_at.is_(None),
                    )
                )
            ).all()
        )
        if exp_ids
        else []
    )
    splits_raw = (
        list(
            (
                await db.scalars(
                    select(ExpenseSplit).where(
                        ExpenseSplit.expense_id.in_(exp_ids),
                        ExpenseSplit.deleted_at.is_(None),
                    )
                )
            ).all()
        )
        if exp_ids
        else []
    )

    user_ids: set[UUID] = (
        {p.user_id for p in payers_raw}
        | {s.user_id for s in splits_raw}
        | {st.from_user_id for st in settlements}
        | {st.to_user_id for st in settlements}
    )
    profiles = (
        {
            p.id: p
            for p in (
                await db.scalars(select(Profile).where(Profile.id.in_(user_ids)))
            ).all()
        }
        if user_ids
        else {}
    )

    payers_map: dict[UUID, list[tuple[str, int]]] = defaultdict(list)
    for pr in payers_raw:
        name = profiles[pr.user_id].full_name if pr.user_id in profiles else "Member"
        payers_map[pr.expense_id].append((name, int(pr.amount_paise)))

    splits_map: dict[UUID, list[tuple[str, int]]] = defaultdict(list)
    for sp in splits_raw:
        name = profiles[sp.user_id].full_name if sp.user_id in profiles else "Member"
        splits_map[sp.expense_id].append((name, int(sp.amount_paise)))

    return expenses, settlements, payers_map, splits_map, profiles


@group_exports_router.get("/{group_id}/export.csv")
async def export_group_csv(
    group_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Export group member balances, itemized expenses, and settlements as UTF-8 CSV."""
    plan = await build_group_settle_up_plan(
        db, group_id=group_id, caller_id=current_user.id
    )
    (
        expenses,
        settlements,
        payers_map,
        splits_map,
        profiles,
    ) = await _load_group_ledger_rows(db, group_id=group_id)

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "Section",
            "Date (IST)",
            "Description / Parties",
            "Category / Method",
            "Split Type / Details",
            "Amount (Paise)",
            "Amount (INR)",
        ]
    )
    writer.writerow(
        [
            "SUMMARY",
            "",
            _csv_cell(plan.group_name),
            _csv_cell(plan.group_type.upper()),
            (
                f"Simplify={'ON' if plan.effective_simplify else 'OFF'}; "
                f"Settled={format_inr(plan.total_settled_paise)}"
            ),
            plan.total_spend_paise,
            format_inr(plan.total_spend_paise),
        ]
    )

    for mb in plan.member_balances:
        writer.writerow(
            [
                "BALANCE",
                "",
                _csv_cell(mb.full_name),
                _csv_cell(mb.role),
                _csv_cell(mb.upi_id or ""),
                mb.net_paise,
                format_inr(mb.net_paise),
            ]
        )

    for tx in plan.suggested_payments:
        writer.writerow(
            [
                "SETTLE_PLAN",
                "",
                _csv_cell(f"{tx.from_user.full_name} -> {tx.to_user.full_name}"),
                "TRANSFER",
                _csv_cell(tx.to_user.upi_id or ""),
                tx.amount_paise,
                format_inr(tx.amount_paise),
            ]
        )

    for exp in expenses:
        paid_by = "; ".join(
            f"{name}: {format_inr(amt)}" for name, amt in payers_map[exp.id]
        )
        split_with = "; ".join(
            f"{name}: {format_inr(amt)}" for name, amt in splits_map[exp.id]
        )
        writer.writerow(
            [
                "EXPENSE",
                _fmt_ist(exp.occurred_at),
                _csv_cell(exp.description),
                _csv_cell(exp.category),
                _csv_cell(
                    f"{exp.split_type} | Paid by [{paid_by}] | Splits [{split_with}]"
                ),
                exp.amount_paise,
                format_inr(exp.amount_paise),
            ]
        )

    for stl in settlements:
        from_name = (
            profiles[stl.from_user_id].full_name
            if stl.from_user_id in profiles
            else "Member"
        )
        to_name = (
            profiles[stl.to_user_id].full_name if stl.to_user_id in profiles else "Member"
        )
        writer.writerow(
            [
                "SETTLEMENT",
                _fmt_ist(stl.settled_at),
                _csv_cell(f"{from_name} paid {to_name}"),
                _csv_cell(stl.method.upper()),
                _csv_cell(stl.note),
                stl.amount_paise,
                format_inr(stl.amount_paise),
            ]
        )

    filename = f"splitit-{_safe_filename(plan.group_name)}.csv"
    csv_bytes = ("\ufeff" + buf.getvalue()).encode("utf-8")
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@group_exports_router.get("/{group_id}/export.pdf")
async def export_group_pdf(
    group_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Render a structured multi-section group ledger PDF report using fpdf2."""
    plan = await build_group_settle_up_plan(
        db, group_id=group_id, caller_id=current_user.id
    )
    (
        expenses,
        settlements,
        payers_map,
        _splits_map,
        profiles,
    ) = await _load_group_ledger_rows(db, group_id=group_id)

    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()

    pdf.set_font("Helvetica", "B", 16)
    pdf.cell(
        0,
        10,
        _pdf_text(f"SplitIt Group Statement: {plan.group_name}"),
        new_x="LMARGIN",
        new_y="NEXT",
    )
    pdf.set_font("Helvetica", "", 10)
    pdf.cell(
        0,
        6,
        _pdf_text(
            f"Type: {plan.group_type.title()} | "
            f"Total Spend: {format_inr(plan.total_spend_paise)} | "
            f"Settled: {format_inr(plan.total_settled_paise)} | "
            f"Expenses: {plan.expense_count}"
        ),
        new_x="LMARGIN",
        new_y="NEXT",
    )
    pdf.ln(4)

    pdf.set_font("Helvetica", "B", 12)
    pdf.cell(0, 8, "Member Balances", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "", 10)
    for mb in plan.member_balances:
        pdf.cell(
            0,
            6,
            _pdf_text(f"- {mb.full_name} ({mb.role}): {format_inr(mb.net_paise)}"),
            new_x="LMARGIN",
            new_y="NEXT",
        )
    pdf.ln(3)

    pdf.set_font("Helvetica", "B", 12)
    mode_label = "Simplified" if plan.effective_simplify else "Pairwise"
    pdf.cell(
        0,
        8,
        f"Suggested Settle-Up Plan ({mode_label})",
        new_x="LMARGIN",
        new_y="NEXT",
    )
    pdf.set_font("Helvetica", "", 10)
    if not plan.suggested_payments:
        pdf.cell(0, 6, "All balances are settled.", new_x="LMARGIN", new_y="NEXT")
    else:
        for tx in plan.suggested_payments:
            line = (
                f"- {tx.from_user.full_name} pays "
                f"{tx.to_user.full_name}: {format_inr(tx.amount_paise)}"
            )
            pdf.cell(
                0,
                6,
                _pdf_text(line),
                new_x="LMARGIN",
                new_y="NEXT",
            )
    pdf.ln(3)

    pdf.set_font("Helvetica", "B", 12)
    pdf.cell(0, 8, f"Expenses ({len(expenses)})", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "", 9)
    if not expenses:
        pdf.cell(0, 6, "No expenses recorded.", new_x="LMARGIN", new_y="NEXT")
    else:
        for exp in expenses:
            paid_summary = ", ".join(
                f"{name} ({format_inr(amt)})" for name, amt in payers_map[exp.id]
            )
            desc_meta = (
                f"{_fmt_ist(exp.occurred_at)} | {exp.description} "
                f"[{exp.category}, {exp.split_type}] - "
                f"{format_inr(exp.amount_paise)} (Paid by: {paid_summary})"
            )
            pdf.multi_cell(
                0,
                5,
                _pdf_text(desc_meta),
                new_x="LMARGIN",
                new_y="NEXT",
            )
    pdf.ln(3)

    pdf.set_font("Helvetica", "B", 12)
    pdf.cell(0, 8, f"Settlements ({len(settlements)})", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "", 9)
    if not settlements:
        pdf.cell(0, 6, "No settlements recorded.", new_x="LMARGIN", new_y="NEXT")
    else:
        for stl in settlements:
            from_name = (
                profiles[stl.from_user_id].full_name
                if stl.from_user_id in profiles
                else "Member"
            )
            to_name = (
                profiles[stl.to_user_id].full_name
                if stl.to_user_id in profiles
                else "Member"
            )
            pdf.multi_cell(
                0,
                5,
                _pdf_text(
                    f"{_fmt_ist(stl.settled_at)} | {from_name} paid {to_name} "
                    f"{format_inr(stl.amount_paise)} via {stl.method.upper()}"
                    f"{' - ' + stl.note if stl.note else ''}"
                ),
                new_x="LMARGIN",
                new_y="NEXT",
            )

    raw_pdf = bytes(pdf.output())
    filename = f"splitit-{_safe_filename(plan.group_name)}.pdf"
    return Response(
        content=raw_pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@me_exports_router.get("/export.csv")
async def export_my_ledger_csv(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Export caller's personal balances and recent expenses as UTF-8 CSV."""
    overall = await get_overall_balances(current_user=current_user, db=db)

    group_ids = [g.group_id for g in overall.groups]
    groups_map = (
        {
            g.id: g.name
            for g in (
                await db.scalars(select(Group).where(Group.id.in_(group_ids)))
            ).all()
        }
        if group_ids
        else {}
    )

    participant_exp_ids = select(ExpenseSplit.expense_id).where(
        ExpenseSplit.user_id == current_user.id,
        ExpenseSplit.deleted_at.is_(None),
    )
    payer_exp_ids = select(ExpensePayer.expense_id).where(
        ExpensePayer.user_id == current_user.id,
        ExpensePayer.deleted_at.is_(None),
    )
    expenses = list(
        (
            await db.scalars(
                select(Expense)
                .where(
                    Expense.deleted_at.is_(None),
                    or_(
                        and_(Expense.group_id.in_(group_ids))
                        if group_ids
                        else Expense.id.is_(None),
                        Expense.id.in_(participant_exp_ids),
                        Expense.id.in_(payer_exp_ids),
                    ),
                )
                .order_by(Expense.occurred_at.desc())
                .limit(500)
            )
        ).all()
    )

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "Section",
            "Date (IST)",
            "Scope / Name",
            "Details",
            "Amount (Paise)",
            "Amount (INR)",
        ]
    )
    writer.writerow(
        [
            "OVERALL",
            "",
            _csv_cell(current_user.profile.full_name),
            (
                f"Owed to you={format_inr(overall.you_are_owed_paise)}; "
                f"You owe={format_inr(overall.you_owe_paise)}"
            ),
            overall.total_net_paise,
            format_inr(overall.total_net_paise),
        ]
    )
    for grp in overall.groups:
        writer.writerow(
            [
                "GROUP",
                "",
                _csv_cell(grp.group_name),
                _csv_cell(grp.group_type),
                grp.net_paise,
                format_inr(grp.net_paise),
            ]
        )
    for fr in overall.friends:
        writer.writerow(
            [
                "FRIEND_1_TO_1",
                "",
                _csv_cell(fr.full_name),
                _csv_cell(fr.email),
                fr.net_paise,
                format_inr(fr.net_paise),
            ]
        )
    for exp in expenses:
        scope_label = (
            groups_map.get(exp.group_id, "1:1 Direct") if exp.group_id else "1:1 Direct"
        )
        writer.writerow(
            [
                "EXPENSE",
                _fmt_ist(exp.occurred_at),
                _csv_cell(scope_label),
                _csv_cell(f"{exp.description} [{exp.category}, {exp.split_type}]"),
                exp.amount_paise,
                format_inr(exp.amount_paise),
            ]
        )

    csv_bytes = ("\ufeff" + buf.getvalue()).encode("utf-8")
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": 'attachment; filename="splitit-personal-ledger.csv"'
        },
    )
