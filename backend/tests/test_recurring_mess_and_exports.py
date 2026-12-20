import json
from collections.abc import AsyncGenerator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.api.v1.recurring import compute_next_occurrence
from app.core.auth import (
    JWKSProvider,
    SupabaseAdminGateway,
    get_jwks_provider,
    get_supabase_admin,
)
from app.core.config import Settings, get_settings
from app.core.rate_limit import reset_rate_limiters
from app.db.base import Base
from app.db.session import build_engine, get_db
from app.domain.expenses import IST_TZ
from app.main import create_app


class _FakeJWKS(JWKSProvider):
    def __init__(self, jwk_dict: dict[str, Any]) -> None:
        super().__init__()
        self._jwk = jwk_dict

    async def get_signing_key(
        self,
        settings: Settings,
        kid: str | None,
        *,
        force_refresh: bool = False,
    ) -> Any:
        _ = (settings, force_refresh, kid)
        return jwt.PyJWK.from_dict(self._jwk).key


class _NoopSupabaseAdmin(SupabaseAdminGateway):
    pass


def _auth_header(
    private_key: ec.EllipticCurvePrivateKey,
    kid: str,
    *,
    sub: UUID,
    email: str,
    full_name: str,
) -> dict[str, str]:
    now = datetime.now(UTC)
    token = jwt.encode(
        {
            "iss": "https://mockproj.supabase.co/auth/v1",
            "aud": "authenticated",
            "sub": str(sub),
            "email": email,
            "role": "authenticated",
            "is_anonymous": False,
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=20)).timestamp()),
            "app_metadata": {"email_verified": True, "provider": "email"},
            "user_metadata": {"full_name": full_name},
        },
        private_key,
        algorithm="ES256",
        headers={"kid": kid},
    )
    return {"Authorization": f"Bearer {token}"}


async def _make_test_env(
    tmp_path: Path,
) -> tuple[Any, ec.EllipticCurvePrivateKey, str, Any]:
    reset_rate_limiters()
    private_key = ec.generate_private_key(ec.SECP256R1())
    jwk_dict = json.loads(jwt.algorithms.ECAlgorithm.to_jwk(private_key.public_key()))
    kid = "features-key-1"
    jwk_dict["kid"] = kid

    settings = Settings(
        APP_ENV="test",
        DATABASE_URL=f"sqlite+aiosqlite:///{tmp_path / 'features.db'}",
        SUPABASE_URL="https://mockproj.supabase.co",
        SUPABASE_JWT_AUDIENCE="authenticated",
        SUPABASE_SERVICE_ROLE_KEY="test-service-role-key",
        CRON_SECRET="test-cron-secret-123",
    )
    engine = build_engine(settings.DATABASE_URL)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_maker = async_sessionmaker(
        bind=engine, class_=AsyncSession, expire_on_commit=False
    )

    async def override_get_db() -> AsyncGenerator[AsyncSession]:
        async with session_maker() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise

    fake_jwks = _FakeJWKS(jwk_dict)
    fake_admin = _NoopSupabaseAdmin(settings)
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_jwks_provider] = lambda: fake_jwks
    app.dependency_overrides[get_supabase_admin] = lambda: fake_admin
    return app, private_key, kid, engine


def test_recurring_cadence_ist_month_end_clamping() -> None:
    jan_31_ist = datetime(2026, 1, 31, 9, 0, tzinfo=IST_TZ)
    feb_next = compute_next_occurrence(jan_31_ist.astimezone(UTC), "monthly", 1)
    assert feb_next.astimezone(IST_TZ).strftime("%Y-%m-%d %H:%M") == "2026-02-28 09:00"

    leap_feb_29 = datetime(2024, 2, 29, 10, 0, tzinfo=IST_TZ)
    next_year = compute_next_occurrence(leap_feb_29.astimezone(UTC), "yearly", 1)
    assert next_year.astimezone(IST_TZ).strftime("%Y-%m-%d %H:%M") == "2025-02-28 10:00"


@pytest.mark.asyncio
async def test_recurring_exports_mess_and_reminders_end_to_end(tmp_path: Path) -> None:
    app, pk, kid, engine = await _make_test_env(tmp_path)
    aarav_id, rohan_id, priya_id = uuid4(), uuid4(), uuid4()
    h_aarav = _auth_header(
        pk, kid, sub=aarav_id, email="aarav@iitb.ac.in", full_name="Aarav Mehta"
    )
    h_rohan = _auth_header(
        pk, kid, sub=rohan_id, email="rohan@iitb.ac.in", full_name="Rohan Sharma"
    )
    h_priya = _auth_header(
        pk, kid, sub=priya_id, email="priya@iitb.ac.in", full_name="Priya Nair"
    )

    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://testserver"
        ) as client:
            for hdr, upi in [
                (h_aarav, "aarav@okaxis"),
                (h_rohan, "rohan@oksbi"),
                (h_priya, "priya@okicici"),
            ]:
                r = await client.patch("/api/v1/me", json={"upi_id": upi}, headers=hdr)
                assert r.status_code == 200

            grp_res = await client.post(
                "/api/v1/groups",
                json={
                    "name": "Hostel 4 Mess",
                    "group_type": "mess",
                    "simplify_debts": True,
                },
                headers=h_aarav,
            )
            assert grp_res.status_code == 201
            group_id = grp_res.json()["id"]

            for email in ("rohan@iitb.ac.in", "priya@iitb.ac.in"):
                add_m = await client.post(
                    f"/api/v1/groups/{group_id}/members",
                    json={"email": email},
                    headers=h_aarav,
                )
                assert add_m.status_code == 200

            # 1. Recurring rule + manual run + cron due run
            past_due = (datetime.now(UTC) - timedelta(days=2)).isoformat()
            rec_res = await client.post(
                "/api/v1/recurring",
                json={
                    "group_id": group_id,
                    "description": "=Wi-Fi Fiber Bill",
                    "category": "utilities",
                    "split_type": "equal",
                    "amount_paise": 150_000,
                    "cadence": "monthly",
                    "interval_count": 1,
                    "next_run_at": past_due,
                    "payers": [{"user_id": str(aarav_id), "amount_paise": 150_000}],
                    "splits": [
                        {"user_id": str(aarav_id)},
                        {"user_id": str(rohan_id)},
                        {"user_id": str(priya_id)},
                    ],
                },
                headers=h_aarav,
            )
            assert rec_res.status_code == 201
            rule_id = rec_res.json()["id"]

            # Cron endpoint enforces secret
            bad_cron = await client.post(
                "/api/v1/recurring/process-due",
                headers={"X-Cron-Secret": "wrong"},
            )
            assert bad_cron.status_code == 403

            due_run = await client.post(
                "/api/v1/recurring/process-due",
                headers={"X-Cron-Secret": "test-cron-secret-123"},
            )
            assert due_run.status_code == 200
            assert due_run.json()["processed"] == 1

            # Manual run immediately logs next period cleanly
            manual_run = await client.post(
                f"/api/v1/recurring/{rule_id}/run",
                headers=h_aarav,
            )
            assert manual_run.status_code == 200
            assert manual_run.json()["expense"]["amount_paise"] == 150_000

            # Pause & delete rule cleanly
            pause_res = await client.patch(
                f"/api/v1/recurring/{rule_id}",
                json={"is_active": False, "amount_paise": 180_000},
                headers=h_aarav,
            )
            assert pause_res.status_code == 200
            assert pause_res.json()["is_active"] is False
            assert pause_res.json()["amount_paise"] == 180_000

            # 2. Mess Mode (split monthly bill by days present)
            save_mess = await client.put(
                f"/api/v1/groups/{group_id}/mess/2026-11",
                json={
                    "total_bill_paise": 100_001,
                    "paid_by_user_id": str(aarav_id),
                    "attendance": [
                        {"user_id": str(aarav_id), "days_present": 25},
                        {"user_id": str(rohan_id), "days_present": 20},
                        {"user_id": str(priya_id), "days_present": 15},
                    ],
                },
                headers=h_aarav,
            )
            assert save_mess.status_code == 200
            preview_shares = [m["share_paise"] for m in save_mess.json()["members"]]
            assert sum(preview_shares) == 100_001

            fin_mess = await client.post(
                f"/api/v1/groups/{group_id}/mess/2026-11/finalize",
                json={
                    "description": "Nov Hostel Mess",
                    "total_bill_paise": 100_001,
                    "paid_by_user_id": str(aarav_id),
                    "attendance": [
                        {"user_id": str(aarav_id), "days_present": 25},
                        {"user_id": str(rohan_id), "days_present": 20},
                        {"user_id": str(priya_id), "days_present": 15},
                    ],
                },
                headers=h_aarav,
            )
            assert fin_mess.status_code == 201
            assert fin_mess.json()["finalized"] is True
            assert fin_mess.json()["expense_id"] is not None

            # Re-finalizing same month is rejected (409)
            dup_mess = await client.post(
                f"/api/v1/groups/{group_id}/mess/2026-11/finalize",
                json={
                    "total_bill_paise": 100_001,
                    "paid_by_user_id": str(aarav_id),
                    "attendance": [{"user_id": str(aarav_id), "days_present": 25}],
                },
                headers=h_aarav,
            )
            assert dup_mess.status_code == 409

            # 3. Payment Reminders + 24h cooldown
            rem_res = await client.post(
                "/api/v1/reminders",
                json={
                    "group_id": group_id,
                    "recipient_id": str(rohan_id),
                    "channel": "email",
                    "message": "Kindly settle Nov mess + Wi-Fi",
                },
                headers=h_aarav,
            )
            assert rem_res.status_code == 201
            assert rem_res.json()["delivery_status"] == "in_app_only"
            assert rem_res.json()["amount_paise"] > 0

            # Immediate duplicate reminder trips 24h cooldown
            cooldown_res = await client.post(
                "/api/v1/reminders",
                json={
                    "group_id": group_id,
                    "recipient_id": str(rohan_id),
                    "channel": "in_app",
                },
                headers=h_aarav,
            )
            assert cooldown_res.status_code == 429

            # Creditor cannot be reminded by debtor
            bad_rem = await client.post(
                "/api/v1/reminders",
                json={
                    "group_id": group_id,
                    "recipient_id": str(aarav_id),
                    "channel": "in_app",
                },
                headers=h_rohan,
            )
            assert bad_rem.status_code == 422

            # Rohan received in-app reminder notification
            rohan_notifs = await client.get("/api/v1/notifications", headers=h_rohan)
            assert rohan_notifs.status_code == 200
            assert any(
                "Payment reminder" in n["title"]
                for n in rohan_notifs.json()["notifications"]
            )

            # 4. CSV & PDF Group Exports + Personal CSV Export
            csv_res = await client.get(
                f"/api/v1/groups/{group_id}/export.csv", headers=h_aarav
            )
            assert csv_res.status_code == 200
            csv_text = csv_res.text
            assert "'=Wi-Fi Fiber Bill" in csv_text  # Formula injection guarded
            assert "Nov Hostel Mess" in csv_text

            pdf_res = await client.get(
                f"/api/v1/groups/{group_id}/export.pdf", headers=h_aarav
            )
            assert pdf_res.status_code == 200
            assert pdf_res.headers["content-type"] == "application/pdf"
            assert pdf_res.content.startswith(b"%PDF-")
            assert len(pdf_res.content) > 1000

            me_csv = await client.get("/api/v1/me/export.csv", headers=h_aarav)
            assert me_csv.status_code == 200
            assert "Hostel 4 Mess" in me_csv.text
    finally:
        await engine.dispose()
