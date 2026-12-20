"""Production / staging smoke test for SplitIt backend API & frontend static routes.

Usage:
    .venv/bin/python scripts/smoke_test.py \
        --api-url http://127.0.0.1:8000 \
        --frontend-url http://127.0.0.1:4179 \
        --cors-origin http://localhost:5173
"""

from __future__ import annotations

import argparse
import asyncio

import httpx


async def run_smoke(
    api_url: str,
    frontend_url: str | None,
    cors_origin: str,
) -> int:
    """Validate health, DB readiness, security headers, CORS, 401 guard & PWA shell."""
    failures: list[str] = []

    async with httpx.AsyncClient(timeout=15.0) as client:
        base_api = api_url.rstrip("/")

        health = await client.get(f"{base_api}/api/v1/health")
        if health.status_code != 200 or health.json().get("status") != "ok":
            failures.append(f"/api/v1/health -> {health.status_code} {health.text}")
        if health.headers.get("x-content-type-options") != "nosniff":
            failures.append("Missing X-Content-Type-Options: nosniff")
        if health.headers.get("x-frame-options") != "DENY":
            failures.append("Missing X-Frame-Options: DENY")

        db = await client.get(f"{base_api}/api/v1/health/db")
        if db.status_code != 200 or db.json().get("database") != "connected":
            failures.append(f"/api/v1/health/db -> {db.status_code} {db.text}")

        openapi = await client.get(f"{base_api}/api/v1/openapi.json")
        paths = openapi.json().get("paths", {}) if openapi.status_code == 200 else {}
        required_paths = [
            "/api/v1/me",
            "/api/v1/groups",
            "/api/v1/expenses",
            "/api/v1/balances",
            "/api/v1/settlements",
            "/api/v1/recurring",
            "/api/v1/reminders",
        ]
        for expected in required_paths:
            if expected not in paths:
                failures.append(f"OpenAPI missing expected path: {expected}")

        anon = await client.get(f"{base_api}/api/v1/groups")
        if anon.status_code != 401:
            failures.append(f"Expected 401 on anonymous /groups, got {anon.status_code}")

        preflight = await client.options(
            f"{base_api}/api/v1/health",
            headers={
                "Origin": cors_origin,
                "Access-Control-Request-Method": "GET",
            },
        )
        if preflight.headers.get("access-control-allow-origin") != cors_origin:
            failures.append(
                f"CORS preflight header mismatch for {cors_origin}: "
                f"{preflight.headers.get('access-control-allow-origin')}"
            )

        if frontend_url:
            base_fe = frontend_url.rstrip("/")
            for route, ct_sub in (
                ("/welcome", "text/html"),
                ("/login", "text/html"),
                ("/manifest.webmanifest", "application/"),
                ("/robots.txt", "text/plain"),
                ("/sw.js", "javascript"),
            ):
                resp = await client.get(f"{base_fe}{route}")
                ct = resp.headers.get("content-type", "")
                if resp.status_code != 200 or ct_sub not in ct:
                    failures.append(f"Frontend {route} -> {resp.status_code} ct={ct}")

    if failures:
        print("SMOKE TEST FAILED:")
        for item in failures:
            print(f" - {item}")
        return 1

    print(
        f"SMOKE TEST PASSED (api={api_url}, frontend={frontend_url or 'skipped'}, "
        f"openapi_paths={len(paths)})"
    )
    return 0


def main() -> None:
    parser = argparse.ArgumentParser(description="SplitIt production smoke test")
    parser.add_argument("--api-url", default="http://127.0.0.1:8000")
    parser.add_argument("--frontend-url", default=None)
    parser.add_argument("--cors-origin", default="http://localhost:5173")
    args = parser.parse_args()
    code = asyncio.run(
        run_smoke(
            api_url=args.api_url,
            frontend_url=args.frontend_url,
            cors_origin=args.cors_origin,
        )
    )
    raise SystemExit(code)


if __name__ == "__main__":
    main()
