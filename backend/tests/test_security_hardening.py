import re
import time
from collections import deque
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.errors import ApiError
from app.core.rate_limit import SlidingWindowRateLimiter
from app.main import create_app

_TABLES_REQUIRING_RLS = {
    "profiles",
    "groups",
    "group_members",
    "invites",
    "friendships",
    "expenses",
    "expense_payers",
    "expense_splits",
    "settlements",
    "comments",
    "activity_log",
    "notifications",
    "recurring_rules",
    "mess_cycles",
    "mess_attendance",
    "payment_reminders",
}


def test_supabase_migrations_enable_rls_on_every_public_table() -> None:
    repo_root = Path(__file__).resolve().parents[2]
    migrations_dir = repo_root / "supabase" / "migrations"
    sql_blob = "\n".join(
        p.read_text(encoding="utf-8") for p in sorted(migrations_dir.glob("*.sql"))
    )

    rls_tables = set(
        re.findall(
            r"alter\s+table\s+(?:public\.)?([a-z_]+)\s+enable\s+row\s+level\s+security",
            sql_blob,
            flags=re.IGNORECASE,
        )
    )
    policy_tables = set(
        re.findall(
            r"create\s+policy\s+\S+\s+on\s+(?:public\.)?([a-z_]+)",
            sql_blob,
            flags=re.IGNORECASE,
        )
    )
    assert _TABLES_REQUIRING_RLS.issubset(rls_tables)
    assert _TABLES_REQUIRING_RLS.issubset(policy_tables)


@pytest.mark.asyncio
async def test_security_headers_csp_cache_and_hsts(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.core import config as config_mod

    config_mod.get_settings.cache_clear()
    monkeypatch.setenv("APP_ENV", "production")
    prod_settings = config_mod.get_settings()
    assert prod_settings.is_production is True

    app = create_app()
    transport = ASGITransport(app=app)
    try:
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            health = await client.get("/api/v1/health")
            assert health.status_code == 200
            assert health.headers["x-content-type-options"] == "nosniff"
            assert health.headers["x-frame-options"] == "DENY"
            assert health.headers["cross-origin-opener-policy"] == "same-origin"
            assert health.headers["x-permitted-cross-domain-policies"] == "none"
            assert "no-store" in health.headers["cache-control"]
            assert "default-src 'none'" in health.headers["content-security-policy"]
            assert "max-age=63072000" in health.headers["strict-transport-security"]

            docs = await client.get("/api/v1/docs")
            assert docs.status_code == 200
            assert "cdn.jsdelivr.net" in docs.headers["content-security-policy"]
    finally:
        config_mod.get_settings.cache_clear()


@pytest.mark.asyncio
async def test_rate_limiter_enforces_429_and_evicts_stale_buckets() -> None:
    limiter = SlidingWindowRateLimiter()
    await limiter.check("login:1.2.3.4", max_requests=2, window_seconds=60)
    await limiter.check("login:1.2.3.4", max_requests=2, window_seconds=60)
    with pytest.raises(ApiError) as exc:
        await limiter.check("login:1.2.3.4", max_requests=2, window_seconds=60)
    assert exc.value.status_code == 429
    assert exc.value.code == "rate_limited"

    # Populate stale buckets beyond sweep threshold and trigger compaction sweep.
    stale_ts = time.monotonic() - 4000.0
    for idx in range(260):
        limiter._buckets[f"stale:{idx}"] = deque([stale_ts])  # noqa: SLF001
    limiter._checks_since_sweep = 256  # noqa: SLF001
    await limiter.check("fresh:9.9.9.9", max_requests=5, window_seconds=60)
    assert not any(k.startswith("stale:") for k in limiter._buckets)  # noqa: SLF001


@pytest.mark.asyncio
async def test_protected_endpoints_reject_anonymous_requests() -> None:
    app = create_app()
    transport = ASGITransport(app=app)
    endpoints = [
        ("GET", "/api/v1/me"),
        ("GET", "/api/v1/me/export.csv"),
        ("GET", "/api/v1/groups"),
        ("GET", "/api/v1/balances"),
        ("GET", "/api/v1/recurring"),
        ("GET", "/api/v1/notifications"),
    ]
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        for method, path in endpoints:
            res = await client.request(method, path)
            assert res.status_code == 401, f"{method} {path} returned {res.status_code}"
