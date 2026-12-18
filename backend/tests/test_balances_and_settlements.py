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
    kid = "settle-key-1"
    jwk_dict["kid"] = kid

    settings = Settings(
        APP_ENV="test",
        DATABASE_URL=f"sqlite+aiosqlite:///{tmp_path / 'settle.db'}",
        SUPABASE_URL="https://mockproj.supabase.co",
        SUPABASE_JWT_AUDIENCE="authenticated",
        SUPABASE_SERVICE_ROLE_KEY="test-service-role-key",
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


@pytest.mark.asyncio
async def test_group_settle_up_plan_simplify_toggle_upi_and_undo(tmp_path: Path) -> None:
    app, pk, kid, engine = await _make_test_env(tmp_path)
    aarav_id, rohan_id, priya_id, outsider_id = uuid4(), uuid4(), uuid4(), uuid4()
    aarav_h = _auth_header(
        pk, kid, sub=aarav_id, email="aarav@iitb.ac.in", full_name="Aarav"
    )
    rohan_h = _auth_header(
        pk, kid, sub=rohan_id, email="rohan@iitb.ac.in", full_name="Rohan"
    )
    priya_h = _auth_header(
        pk, kid, sub=priya_id, email="priya@iitb.ac.in", full_name="Priya"
    )
    outsider_h = _auth_header(
        pk, kid, sub=outsider_id, email="out@iitb.ac.in", full_name="Outsider"
    )

    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://testserver"
        ) as client:
            for hdr, upi in (
                (aarav_h, "aarav@okaxis"),
                (rohan_h, "rohan@oksbi"),
                (priya_h, "priya@okicici"),
                (outsider_h, None),
            ):
                assert (await client.get("/api/v1/me", headers=hdr)).status_code == 200
                if upi:
                    res = await client.patch(
                        "/api/v1/me", headers=hdr, json={"upi_id": upi}
                    )
                    assert res.status_code == 200

            grp = (
                await client.post(
                    "/api/v1/groups",
                    headers=aarav_h,
                    json={"name": "Goa Trip", "group_type": "trip"},
                )
            ).json()
            gid = grp["id"]
            for email in ("rohan@iitb.ac.in", "priya@iitb.ac.in"):
                assert (
                    await client.post(
                        f"/api/v1/groups/{gid}/members",
                        headers=aarav_h,
                        json={"email": email},
                    )
                ).status_code == 200

            # Chain: Aarav pays ₹200 for Rohan; Rohan pays ₹200 for Priya
            assert (
                await client.post(
                    "/api/v1/expenses",
                    headers=aarav_h,
                    json={
                        "group_id": gid,
                        "description": "Cab Ride",
                        "category": "travel",
                        "split_type": "exact",
                        "amount_paise": 20_000,
                        "occurred_at": "2026-12-08T10:00:00Z",
                        "payers": [{"user_id": str(aarav_id), "amount_paise": 20_000}],
                        "splits": [{"user_id": str(rohan_id), "amount_paise": 20_000}],
                    },
                )
            ).status_code == 201
            assert (
                await client.post(
                    "/api/v1/expenses",
                    headers=rohan_h,
                    json={
                        "group_id": gid,
                        "description": "Lunch",
                        "category": "food",
                        "split_type": "exact",
                        "amount_paise": 20_000,
                        "occurred_at": "2026-12-08T13:00:00Z",
                        "payers": [{"user_id": str(rohan_id), "amount_paise": 20_000}],
                        "splits": [{"user_id": str(priya_id), "amount_paise": 20_000}],
                    },
                )
            ).status_code == 201

            # Settle-up plan with Simplify ON vs OFF
            plan_on = (
                await client.get(f"/api/v1/groups/{gid}/settle-up-plan", headers=aarav_h)
            ).json()
            assert plan_on["effective_simplify"] is True
            assert len(plan_on["suggested_payments"]) == 1
            tx = plan_on["suggested_payments"][0]
            assert tx["from_user"]["user_id"] == str(priya_id)
            assert tx["to_user"]["user_id"] == str(aarav_id)
            assert tx["amount_paise"] == 20_000
            assert tx["upi_link"] is not None
            assert "pa=aarav%40okaxis" in tx["upi_link"]
            assert "am=200.00" in tx["upi_link"]
            assert len(plan_on["pairwise_payments"]) == 2
            assert plan_on["total_spend_paise"] == 40_000
            assert len(plan_on["category_totals"]) == 2

            # Live preview override simplify=false shows 2 pairwise debts
            plan_off = (
                await client.get(
                    f"/api/v1/groups/{gid}/settle-up-plan?simplify=false",
                    headers=aarav_h,
                )
            ).json()
            assert plan_off["effective_simplify"] is False
            assert len(plan_off["suggested_payments"]) == 2

            # Outsider denied
            assert (
                await client.get(
                    f"/api/v1/groups/{gid}/settle-up-plan", headers=outsider_h
                )
            ).status_code == 403

            # Record Priya -> Aarav UPI settlement with idempotency key
            idem = f"settle-{uuid4()}"
            s1 = await client.post(
                "/api/v1/settlements",
                headers={**priya_h, "Idempotency-Key": idem},
                json={
                    "group_id": gid,
                    "from_user_id": str(priya_id),
                    "to_user_id": str(aarav_id),
                    "amount_paise": 20_000,
                    "method": "upi",
                    "note": "Settled via GPay",
                },
            )
            assert s1.status_code == 201
            sid = s1.json()["id"]
            assert s1.json()["method"] == "upi"
            assert "am=200.00" in s1.json()["upi_link"]

            # Idempotent replay returns 200 without duplicating settlement
            s1_replay = await client.post(
                "/api/v1/settlements",
                headers={**priya_h, "Idempotency-Key": idem},
                json={
                    "group_id": gid,
                    "from_user_id": str(priya_id),
                    "to_user_id": str(aarav_id),
                    "amount_paise": 20_000,
                    "method": "upi",
                },
            )
            assert s1_replay.status_code == 200
            assert s1_replay.json()["id"] == sid

            # Group balances now all ₹0.00 (no suggested payments) & expenses unchanged
            after_plan = (
                await client.get(f"/api/v1/groups/{gid}/settle-up-plan", headers=aarav_h)
            ).json()
            assert after_plan["suggested_payments"] == []
            assert after_plan["total_spend_paise"] == 40_000
            assert after_plan["total_settled_paise"] == 20_000
            assert all(m["net_paise"] == 0 for m in after_plan["member_balances"])

            # Soft-delete settlement (Undo flow) brings balance back, restore clears again
            del_s = await client.delete(f"/api/v1/settlements/{sid}", headers=aarav_h)
            assert del_s.status_code == 200
            reopened_plan = (
                await client.get(f"/api/v1/groups/{gid}/settle-up-plan", headers=aarav_h)
            ).json()
            assert len(reopened_plan["suggested_payments"]) == 1

            rest_s = await client.post(
                f"/api/v1/settlements/{sid}/restore", headers=aarav_h
            )
            assert rest_s.status_code == 200
            assert rest_s.json()["deleted_at"] is None
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_overall_balances_direct_friend_settlement_and_notifications(
    tmp_path: Path,
) -> None:
    app, pk, kid, engine = await _make_test_env(tmp_path)
    aarav_id, rohan_id = uuid4(), uuid4()
    aarav_h = _auth_header(pk, kid, sub=aarav_id, email="a@iitb.ac.in", full_name="Aarav")
    rohan_h = _auth_header(pk, kid, sub=rohan_id, email="r@iitb.ac.in", full_name="Rohan")

    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://testserver"
        ) as client:
            for hdr, upi in ((aarav_h, "aarav@okaxis"), (rohan_h, "rohan@oksbi")):
                assert (
                    await client.patch("/api/v1/me", headers=hdr, json={"upi_id": upi})
                ).status_code == 200

            # Friend request -> notification for Rohan -> accept
            f_req = await client.post(
                "/api/v1/friends", headers=aarav_h, json={"email": "r@iitb.ac.in"}
            )
            assert f_req.status_code == 201
            fid = f_req.json()["friendship_id"]
            assert (
                await client.post(f"/api/v1/friends/{fid}/accept", headers=rohan_h)
            ).status_code == 200

            # 1:1 expense: Aarav pays ₹300 split equally -> Rohan owes Aarav ₹150
            assert (
                await client.post(
                    "/api/v1/expenses",
                    headers=aarav_h,
                    json={
                        "description": "Irani Chai & Bun Maska",
                        "category": "food",
                        "split_type": "equal",
                        "amount_paise": 30_000,
                        "occurred_at": "2026-12-09T07:00:00Z",
                        "payers": [{"user_id": str(aarav_id), "amount_paise": 30_000}],
                        "splits": [
                            {"user_id": str(aarav_id)},
                            {"user_id": str(rohan_id)},
                        ],
                    },
                )
            ).status_code == 201

            rohan_bal = (await client.get("/api/v1/balances", headers=rohan_h)).json()
            assert rohan_bal["total_net_paise"] == -15_000
            assert rohan_bal["you_owe_paise"] == 15_000
            assert rohan_bal["friends"][0]["upi_link"] is not None
            assert "pa=aarav%40okaxis" in rohan_bal["friends"][0]["upi_link"]

            # Trying to remove friend while non-zero 1:1 fails cleanly
            assert (
                await client.delete(f"/api/v1/friends/{fid}", headers=rohan_h)
            ).status_code == 409

            # Aarav sends a 1:1 payment reminder to Rohan, then hits 24h cooldown
            rem_res = await client.post(
                "/api/v1/reminders",
                headers=aarav_h,
                json={
                    "recipient_id": str(rohan_id),
                    "channel": "in_app",
                    "message": "Kindly settle Metro cab",
                },
            )
            assert rem_res.status_code == 201
            assert rem_res.json()["delivery_status"] == "in_app_only"
            assert rem_res.json()["amount_paise"] == 15_000

            cooldown_res = await client.post(
                "/api/v1/reminders",
                headers=aarav_h,
                json={"recipient_id": str(rohan_id), "channel": "in_app"},
            )
            assert cooldown_res.status_code == 429

            bad_rem = await client.post(
                "/api/v1/reminders",
                headers=rohan_h,
                json={"recipient_id": str(aarav_id), "channel": "in_app"},
            )
            assert bad_rem.status_code == 422

            rem_list = await client.get("/api/v1/reminders", headers=aarav_h)
            assert rem_list.status_code == 200
            assert len(rem_list.json()) == 1

            # Rohan settles ₹150 via cash
            s_cash = await client.post(
                "/api/v1/settlements",
                headers=rohan_h,
                json={
                    "from_user_id": str(rohan_id),
                    "to_user_id": str(aarav_id),
                    "amount_paise": 15_000,
                    "method": "cash",
                    "note": "Paid in hostel",
                },
            )
            assert s_cash.status_code == 201

            # Balances clear to ₹0.00 -> friend removal succeeds!
            rohan_bal_after = (
                await client.get("/api/v1/balances", headers=rohan_h)
            ).json()
            assert rohan_bal_after["total_net_paise"] == 0
            assert (
                await client.delete(f"/api/v1/friends/{fid}", headers=rohan_h)
            ).status_code == 200

            # Settlement list pagination & Activity feed includes 1:1 cash settlement
            s_list = (
                await client.get("/api/v1/settlements?limit=5", headers=aarav_h)
            ).json()
            assert len(s_list["settlements"]) == 1
            assert s_list["settlements"][0]["method"] == "cash"

            act = (await client.get("/api/v1/activity", headers=aarav_h)).json()
            assert act["items"][0]["action"] == "settlement_recorded"
            assert "CASH" in act["items"][0]["summary"]

            # Notifications inbox: Aarav received unread settlement notification
            a_notifs = (await client.get("/api/v1/notifications", headers=aarav_h)).json()
            assert a_notifs["unread_count"] >= 1
            notif_id = a_notifs["notifications"][0]["id"]

            # Cross-user notification mark-read denied
            assert (
                await client.post(
                    f"/api/v1/notifications/{notif_id}/read", headers=rohan_h
                )
            ).status_code == 403

            # Aarav marks single + mark-all cleanly
            read_one = await client.post(
                f"/api/v1/notifications/{notif_id}/read", headers=aarav_h
            )
            assert read_one.status_code == 200
            assert read_one.json()["read_at"] is not None

            read_all = await client.post(
                "/api/v1/notifications/read-all", headers=rohan_h
            )
            assert read_all.status_code == 200
            assert read_all.json()["unread_count"] == 0
    finally:
        await engine.dispose()
