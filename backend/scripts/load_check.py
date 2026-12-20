"""Concurrent async HTTP load check for SplitIt FastAPI endpoints.

Usage:
    .venv/bin/python scripts/load_check.py \
        --base-url http://127.0.0.1:8000 --requests 200 --concurrency 20
"""

from __future__ import annotations

import argparse
import asyncio
import math
import statistics
import time

import httpx


def _percentile(sorted_values: list[float], pct: float) -> float:
    if not sorted_values:
        return 0.0
    rank = (pct / 100.0) * (len(sorted_values) - 1)
    low = int(math.floor(rank))
    high = min(len(sorted_values) - 1, low + 1)
    weight = rank - low
    return sorted_values[low] * (1.0 - weight) + sorted_values[high] * weight


async def run_load_check(
    base_url: str,
    total_requests: int,
    concurrency: int,
    include_db: bool,
) -> int:
    """Execute concurrent GET requests against /health, /health/db, and /openapi.json."""
    semaphore = asyncio.Semaphore(max(1, concurrency))
    endpoints = ["/api/v1/health", "/api/v1/openapi.json"]
    if include_db:
        endpoints.append("/api/v1/health/db")

    latencies_ms: list[float] = []
    status_counts: dict[int, int] = {}
    errors: list[str] = []

    async def worker(client: httpx.AsyncClient, idx: int) -> None:
        path = endpoints[idx % len(endpoints)]
        async with semaphore:
            t0 = time.perf_counter()
            try:
                resp = await client.get(path)
                elapsed = (time.perf_counter() - t0) * 1000.0
                latencies_ms.append(elapsed)
                status_counts[resp.status_code] = (
                    status_counts.get(resp.status_code, 0) + 1
                )
            except Exception as exc:
                errors.append(f"{path}: {exc}")

    t_start = time.perf_counter()
    limits = httpx.Limits(
        max_connections=max(20, concurrency * 2),
        max_keepalive_connections=concurrency,
    )
    async with httpx.AsyncClient(
        base_url=base_url.rstrip("/"),
        timeout=15.0,
        limits=limits,
    ) as client:
        await asyncio.gather(*(worker(client, i) for i in range(total_requests)))
    wall_s = max(0.001, time.perf_counter() - t_start)

    latencies_ms.sort()
    p50 = _percentile(latencies_ms, 50)
    p95 = _percentile(latencies_ms, 95)
    p99 = _percentile(latencies_ms, 99)
    avg = statistics.fmean(latencies_ms) if latencies_ms else 0.0
    rps = total_requests / wall_s
    failures = sum(v for k, v in status_counts.items() if k >= 500) + len(errors)

    print(
        f"Load check target={base_url} total={total_requests} concurrency={concurrency}"
    )
    print(f"Duration={wall_s:.2f}s Throughput={rps:.1f} req/s Statuses={status_counts}")
    print(f"Latency(ms) avg={avg:.1f} p50={p50:.1f} p95={p95:.1f} p99={p99:.1f}")
    if errors:
        print(f"Transport errors ({len(errors)}): {errors[:5]}")
    return 0 if failures == 0 else 1


def main() -> None:
    parser = argparse.ArgumentParser(description="SplitIt HTTP load check")
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--requests", type=int, default=200)
    parser.add_argument("--concurrency", type=int, default=20)
    parser.add_argument("--skip-db", action="store_true")
    args = parser.parse_args()
    code = asyncio.run(
        run_load_check(
            base_url=args.base_url,
            total_requests=args.requests,
            concurrency=args.concurrency,
            include_db=not args.skip_db,
        )
    )
    raise SystemExit(code)


if __name__ == "__main__":
    main()
