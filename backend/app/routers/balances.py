import csv
import io
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.auth.dependencies import get_current_user, require_group_member
from app.database import get_db
from app.models.expense import Expense
from app.models.group import Group
from app.models.settlement import Settlement
from app.models.user import User
from app.schemas.settlement import (
    GroupBalancesResponse,
    MemberBalanceResponse,
    SettlementCreateRequest,
    SettlementResponse,
    SimplifiedTransferResponse,
)
from app.services.ledger import (
    compute_group_balances,
    get_active_group_users_map,
    get_historical_group_users_map,
    lock_group_for_update,
    record_group_activity,
)

router = APIRouter(prefix="/api/groups/{group_id}", tags=["balances-settlements"])


@router.get("/balances", response_model=GroupBalancesResponse)
def get_group_balances(
    group: Group = Depends(require_group_member),
    db: Session = Depends(get_db),
) -> GroupBalancesResponse:
    """Return ledger-derived member net balances and simplified settlement transfers."""
    summary = compute_group_balances(db, group.id)
    return GroupBalancesResponse(
        group_id=summary.group_id,
        balances=[
            MemberBalanceResponse(
                user_id=item.user_id,
                name=item.name,
                email=item.email,
                upi_id=item.upi_id,
                net_balance_paise=item.net_balance_paise,
            )
            for item in summary.balances
        ],
        simplified_transfers=[
            SimplifiedTransferResponse(
                payer_id=tx.payer_id,
                payer_name=tx.payer_name,
                payee_id=tx.payee_id,
                payee_name=tx.payee_name,
                payee_upi_id=tx.payee_upi_id,
                amount_paise=tx.amount_paise,
            )
            for tx in summary.simplified_transfers
        ],
    )


@router.post(
    "/settlements",
    response_model=SettlementResponse,
    status_code=status.HTTP_201_CREATED,
)
def record_settlement(
    payload: SettlementCreateRequest,
    group: Group = Depends(require_group_member),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SettlementResponse:
    """Record a settled payment between two distinct members of the group."""
    lock_group_for_update(db, group.id)
    users_by_id = get_active_group_users_map(db, group.id)
    if current_user.id not in users_by_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this group",
        )
    if payload.payer_id not in users_by_id or payload.payee_id not in users_by_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Both payer_id and payee_id must be members of the group",
        )

    payer = users_by_id[payload.payer_id]
    payee = users_by_id[payload.payee_id]
    settlement = Settlement(
        group_id=group.id,
        payer_id=payload.payer_id,
        payee_id=payload.payee_id,
        amount_paise=payload.amount_paise,
    )
    db.add(settlement)
    record_group_activity(
        db,
        group_id=group.id,
        actor_id=current_user.id,
        event_type="settlement_recorded",
        message=(
            f"{payer.name} paid {payee.name} INR {_format_paise_as_rupees(payload.amount_paise)} "
            f"(recorded by {current_user.name})"
        ),
    )
    db.commit()
    db.refresh(settlement)

    return SettlementResponse(
        id=settlement.id,
        group_id=settlement.group_id,
        payer_id=settlement.payer_id,
        payer_name=payer.name,
        payee_id=settlement.payee_id,
        payee_name=payee.name,
        amount_paise=settlement.amount_paise,
        created_at=settlement.created_at,
    )


@router.get("/settlements", response_model=list[SettlementResponse])
def list_settlements(
    limit: int = Query(default=200, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    group: Group = Depends(require_group_member),
    db: Session = Depends(get_db),
) -> list[SettlementResponse]:
    """List recorded settlements for the group (newest first)."""
    users_by_id = get_historical_group_users_map(db, group.id)
    settlements = db.scalars(
        select(Settlement)
        .where(Settlement.group_id == group.id)
        .order_by(Settlement.created_at.desc(), Settlement.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()

    return [
        SettlementResponse(
            id=item.id,
            group_id=item.group_id,
            payer_id=item.payer_id,
            payer_name=users_by_id[item.payer_id].name if item.payer_id in users_by_id else "Unknown",
            payee_id=item.payee_id,
            payee_name=users_by_id[item.payee_id].name if item.payee_id in users_by_id else "Unknown",
            amount_paise=item.amount_paise,
            created_at=item.created_at,
        )
        for item in settlements
    ]


def _format_paise_as_rupees(paise: int) -> str:
    whole, rem = divmod(paise, 100)
    return f"{whole}.{rem:02d}"


def _sanitize_csv_cell(value: str) -> str:
    """Neutralize spreadsheet formula prefixes (including whitespace-padded triggers)."""
    if not value:
        return value
    stripped = value.lstrip(" \t\r\n")
    if value[0] in ("=", "+", "-", "@", "\t", "\r", "\n") or (
        stripped and stripped[0] in ("=", "+", "-", "@")
    ):
        return "'" + value
    return value


@router.get("/export.csv")
def export_group_ledger_csv(
    group: Group = Depends(require_group_member),
    db: Session = Depends(get_db),
) -> Response:
    """Export group expenses and settlements as a downloadable CSV ledger."""
    users_by_id = get_historical_group_users_map(db, group.id)
    expenses = db.scalars(
        select(Expense)
        .options(selectinload(Expense.splits))
        .where(Expense.group_id == group.id)
        .order_by(Expense.created_at.asc(), Expense.id.asc())
    ).all()
    settlements = db.scalars(
        select(Settlement)
        .where(Settlement.group_id == group.id)
        .order_by(Settlement.created_at.asc(), Settlement.id.asc())
    ).all()

    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        [
            "record_type",
            "id",
            "created_at",
            "title_or_note",
            "payer_name",
            "amount_rupees",
            "amount_paise",
            "split_type",
            "details",
        ]
    )

    for exp in expenses:
        payer_name = users_by_id[exp.paid_by].name if exp.paid_by in users_by_id else "Unknown"
        split_parts = []
        for split in sorted(exp.splits, key=lambda s: str(s.user_id)):
            member_name = (
                users_by_id[split.user_id].name if split.user_id in users_by_id else "Unknown"
            )
            split_parts.append(f"{member_name}: INR {_format_paise_as_rupees(split.amount_paise)}")

        writer.writerow(
            [
                "expense",
                str(exp.id),
                exp.created_at.isoformat(),
                _sanitize_csv_cell(exp.title),
                _sanitize_csv_cell(payer_name),
                _format_paise_as_rupees(exp.amount_paise),
                exp.amount_paise,
                exp.split_type,
                _sanitize_csv_cell("; ".join(split_parts)),
            ]
        )

    for item in settlements:
        payer_name = users_by_id[item.payer_id].name if item.payer_id in users_by_id else "Unknown"
        payee_name = users_by_id[item.payee_id].name if item.payee_id in users_by_id else "Unknown"
        writer.writerow(
            [
                "settlement",
                str(item.id),
                item.created_at.isoformat(),
                "Settlement",
                _sanitize_csv_cell(payer_name),
                _format_paise_as_rupees(item.amount_paise),
                item.amount_paise,
                "",
                _sanitize_csv_cell(f"Paid to {payee_name}"),
            ]
        )

    filename = f"expense-splitter-{str(group.id)[:8]}.csv"
    return Response(
        content=buffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
