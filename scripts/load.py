#!/usr/bin/env python3
"""
stress_test.py - load / stress test for the hotel backend, with an injected network latency (default 500 ms).

  * Latency: a tiny TCP proxy is started inside this script. Every request/response that goes through it is
    delayed so a round trip costs +<latency-ms> (half on the way in, half on the way out). Use 0 to disable.
  * 1 GB RAM: this script cannot shrink a process that is already running. Start the backend with
    run_backend_limited.py (Docker --memory=1g, or java -Xmx1g) and pass --container <name> here to also
    record the backend's peak memory.
  * Virtual users: ramp up to N users who loop over a realistic mix of guest traffic (public browsing,
    logged-in reads, logins, and optionally bookings). Nobody pays.

    python stress_test.py --users 50 --duration 60 --ramp 15
    python stress_test.py --users 200 --duration 120 --ramp 30 --no-writes --container hotel-be-limited
    python stress_test.py --latency-ms 0 --users 20          # same test without the added latency

Exit code is 1 when a threshold (--max-error-rate, --max-p95-ms) is broken, so it can run in CI.
"""
import argparse
import asyncio
import json
import os
import random
import re
import statistics
import subprocess
import sys
import time
import uuid
from collections import Counter, defaultdict
from datetime import date, timedelta
from urllib.parse import urlparse

import httpx


# ======================================================================================
# Latency proxy
# ======================================================================================
class DelayProxy:
    """TCP proxy that holds every chunk for `delay_ms/2` in each direction (order preserved)."""

    def __init__(self, listen_port, target_host, target_port, delay_ms):
        self.listen_port, self.target = listen_port, (target_host, target_port)
        self.half = delay_ms / 2000.0
        self.server = None
        self.connections = 0

    async def start(self):
        self.server = await asyncio.start_server(self._handle, "127.0.0.1", self.listen_port)

    async def stop(self):
        if self.server:
            self.server.close()

    async def _handle(self, creader, cwriter):
        self.connections += 1
        try:
            sreader, swriter = await asyncio.open_connection(*self.target)
        except OSError:
            cwriter.close()
            return
        await asyncio.gather(self._pipe(creader, swriter), self._pipe(sreader, cwriter), return_exceptions=True)

    async def _pipe(self, reader, writer):
        loop = asyncio.get_running_loop()
        queue = asyncio.Queue()

        async def pump_in():
            try:
                while True:
                    data = await reader.read(65536)
                    if not data:
                        break
                    await queue.put((loop.time() + self.half, data))
            except (ConnectionError, OSError):
                pass
            finally:
                await queue.put(None)

        async def pump_out():
            try:
                while True:
                    item = await queue.get()
                    if item is None:
                        break
                    due, data = item
                    wait = due - loop.time()
                    if wait > 0:
                        await asyncio.sleep(wait)
                    writer.write(data)
                    await writer.drain()
            except (ConnectionError, OSError):
                pass
            finally:
                writer.close()

        await asyncio.gather(pump_in(), pump_out())


# ======================================================================================
# Metrics
# ======================================================================================
class Metrics:
    def __init__(self):
        self.samples = []   # (t_rel, label, status, ms)   status: int or 0 for network error/timeout
        self.t0 = time.monotonic()
        self.created_bookings = 0

    def add(self, label, status, ms):
        self.samples.append((time.monotonic() - self.t0, label, status, ms))


def pct(values, p):
    if not values:
        return 0.0
    s = sorted(values)
    return s[min(len(s) - 1, int(round(p / 100 * (len(s) - 1))))]


def is_failure(status):
    return status == 0 or status >= 500


# ======================================================================================
# Virtual users
# ======================================================================================
class World:
    """State shared by all virtual users."""

    def __init__(self, args, client, metrics):
        self.args, self.client, self.m = args, client, metrics
        self.tokens = []          # tokens of pre-created accounts
        self.booking_codes = []   # codes created during the run (for folio lookups)
        self.rooms = []           # sample of rooms from an availability search

    async def req(self, method, path, label=None, token=None, **kw):
        headers = kw.pop("headers", {})
        if token:
            headers["Authorization"] = f"Bearer {token}"
        t0 = time.perf_counter()
        try:
            r = await self.client.request(method, path, headers=headers, **kw)
            status = r.status_code
            try:
                data = r.json().get("data")
            except ValueError:
                data = None
        except httpx.HTTPError:
            status, data = 0, None
        self.m.add(label or f"{method} {path}", status, (time.perf_counter() - t0) * 1000)
        return status, data


def future_range(rng):
    start = date.today() + timedelta(days=rng.randint(1, 60))
    return start.isoformat(), (start + timedelta(days=rng.randint(1, 4))).isoformat()


async def op_room_types(w, u):
    await w.req("GET", "/api/public/rooms/room-types")


async def op_search(w, u):
    cin, cout = future_range(u.rng)
    status, data = await w.req("POST", "/api/public/rooms/available", json={"checkInDate": cin, "checkOutDate": cout, "guestCount": u.rng.randint(1, 3)})
    if status == 200 and isinstance(data, list) and data:
        w.rooms = [(r, cin, cout) for r in data[:20]]


async def op_services(w, u):
    await w.req("GET", "/api/public/services")


async def op_voucher(w, u):
    await w.req("POST", "/api/public/vouchers/apply", json={"code": f"LOAD{u.rng.randint(1, 99)}", "orderAmount": 1000000})


async def op_folio(w, u):
    if w.booking_codes:
        await w.req("GET", f"/api/public/bookings/{u.rng.choice(w.booking_codes)}/folio", label="GET /api/public/bookings/{code}/folio")


async def op_history(w, u):
    await w.req("GET", "/api/customer/bookings/history", token=u.token)


async def op_loyalty(w, u):
    await w.req("GET", u.rng.choice(["/api/customer/loyalty/profile", "/api/customer/loyalty/benefits", "/api/customer/loyalty/transactions"]), token=u.token)


async def op_notifications(w, u):
    await w.req("GET", "/api/notifications/unread-count", token=u.token)
    await w.req("GET", "/api/notifications", token=u.token, params={"page": 0, "size": 20}, label="GET /api/notifications")


async def op_me(w, u):
    await w.req("GET", "/api/auth/me", token=u.token)


async def op_login(w, u):
    # CPU heavy on the server (password hashing) - a good pressure point on a small machine
    name, pwd = u.account
    await w.req("POST", "/api/auth/login", json={"username": name, "password": pwd})


async def op_booking(w, u):
    if not w.rooms:
        return await op_search(w, u)
    room, cin, cout = u.rng.choice(w.rooms)
    cap = (room.get("roomType") or {}).get("capacity") or 2
    status, data = await w.req("POST", "/api/public/bookings", token=u.token, headers={"Idempotency-Key": str(uuid.uuid4())}, json={
        "roomId": room["roomId"], "checkInDate": cin, "checkOutDate": cout, "guestCount": max(1, min(2, cap)),
        "fullName": f"Load Test {u.uid}", "phone": "09" + "".join(u.rng.choice("0123456789") for _ in range(8)),
        "email": f"{u.account[0]}@example.test", "idType": "CCCD", "idNumber": "0" * 12, "nationality": "Vietnam",
        "note": "[stress test] never paid"})
    if status in (200, 201) and data and data.get("bookingCode"):
        w.booking_codes.append(data["bookingCode"])
        w.m.created_bookings += 1


# (function, weight, needs_login)
OPS = [
    (op_room_types, 20, False), (op_search, 25, False), (op_services, 12, False), (op_voucher, 3, False), (op_folio, 5, False),
    (op_history, 10, True), (op_loyalty, 8, True), (op_notifications, 8, True), (op_me, 3, True),
    (op_login, 4, False), (op_booking, 6, True),
]


class User:
    def __init__(self, uid, world):
        self.uid, self.w = uid, world
        self.rng = random.Random(uid * 7919 + 13)
        self.account = world.args_accounts[uid % len(world.args_accounts)]
        self.token = world.tokens[uid % len(world.tokens)] if world.tokens else None

    async def run(self, stop_at, stop_event):
        a = self.w.args
        ops = [o for o in OPS if not (o[0] is op_booking and a.no_writes) and not (o[0] is op_login and a.no_logins)]
        if not self.token:
            ops = [o for o in ops if not o[2]]
        fns, weights = [o[0] for o in ops], [o[1] for o in ops]
        while time.monotonic() < stop_at and not stop_event.is_set():
            await self.rng.choices(fns, weights)[0](self.w, self)
            await asyncio.sleep(self.rng.uniform(*a.think_ms) / 1000)


# ======================================================================================
# Setup, monitoring, report
# ======================================================================================
async def prepare_accounts(world, count, password):
    """Make sure `count` guest accounts exist and keep their tokens (limited concurrency: hashing is slow)."""
    accounts = [(f"stress_user_{i:03d}", password) for i in range(count)]
    world.args_accounts = accounts
    sem = asyncio.Semaphore(4)

    async def one(name, pwd):
        async with sem:
            for attempt in range(2):
                try:
                    r = await world.client.post("/api/auth/login", json={"username": name, "password": pwd})
                    if r.status_code == 200:
                        return r.json()["data"]["accessToken"]
                    await world.client.post("/api/auth/register", json={"username": name, "password": pwd, "fullName": f"Stress User {name[-3:]}", "email": f"{name}@example.test"})
                except httpx.HTTPError:
                    await asyncio.sleep(1)
        return None

    tokens = await asyncio.gather(*(one(n, p) for n, p in accounts))
    world.tokens = [t for t in tokens if t]
    return len(world.tokens)


async def watch_container(name, peak):
    """Poll `docker stats` for the backend's memory (MiB)."""
    while True:
        try:
            out = await asyncio.to_thread(subprocess.run, ["docker", "stats", "--no-stream", "--format", "{{.MemUsage}}|{{.MemPerc}}|{{.CPUPerc}}", name],
                                          capture_output=True, text=True, timeout=15)
            mem, perc, cpu = out.stdout.strip().split("|")
            used, limit = [x.strip() for x in mem.split("/")]

            def mib(s):
                v = float(re.match(r"[\d.]+", s).group())
                return v * {"KiB": 1 / 1024, "MiB": 1, "GiB": 1024}.get(re.search(r"[A-Za-z]+", s).group(), 1)

            peak["mem"] = max(peak.get("mem", 0), mib(used))
            peak["limit"] = mib(limit)
            peak["cpu"] = max(peak.get("cpu", 0), float(cpu.strip("%")))
        except Exception:
            peak["error"] = True
        await asyncio.sleep(2)


async def progress(world, active, stop_at, every=5):
    last_i = 0
    while time.monotonic() < stop_at:
        await asyncio.sleep(every)
        new = world.m.samples[last_i:]
        last_i = len(world.m.samples)
        if new:
            lat = [s[3] for s in new]
            fails = sum(1 for s in new if is_failure(s[2]))
            print(f"  t={time.monotonic() - world.m.t0:5.0f}s users={active[0]:<4} rps={len(new) / every:6.1f} p50={pct(lat, 50):6.0f}ms p95={pct(lat, 95):6.0f}ms errors={fails / len(new) * 100:5.1f}%", flush=True)


def report(m, args, peak, wall):
    s = m.samples
    if not s:
        print("No requests were made - is the backend reachable?")
        return {}, False
    lat = [x[3] for x in s]
    fails = [x for x in s if is_failure(x[2])]
    by_status = Counter("net/timeout" if x[2] == 0 else f"{x[2] // 100}xx" for x in s)
    err_rate = len(fails) / len(s) * 100
    p95 = pct(lat, 95)
    print("\n" + "=" * 96)
    print(f"RESULT  {len(s)} requests in {wall:.0f}s  ({len(s) / wall:.1f} req/s)   users={args.users}   injected latency={args.latency_ms} ms")
    print("=" * 96)
    print(f"latency  p50 {pct(lat, 50):.0f} ms | p90 {pct(lat, 90):.0f} | p95 {p95:.0f} | p99 {pct(lat, 99):.0f} | max {max(lat):.0f} | mean {statistics.mean(lat):.0f}")
    if args.latency_ms:
        print(f"         minus injected {args.latency_ms} ms:  p50 {max(0, pct(lat, 50) - args.latency_ms):.0f} ms | p95 {max(0, p95 - args.latency_ms):.0f} ms   (what the server itself costs)")
    print("status   " + "  ".join(f"{k}: {v}" for k, v in sorted(by_status.items())))
    print(f"errors   {err_rate:.2f}%  (5xx + network errors + timeouts)   bookings created: {m.created_bookings}")
    if peak.get("mem"):
        print(f"backend  peak memory {peak['mem']:.0f} MiB of {peak.get('limit', 0):.0f} MiB   peak CPU {peak.get('cpu', 0):.0f}%")
    elif args.container:
        print(f"backend  could not read docker stats for container '{args.container}'")

    print(f"\n{'endpoint':<50}{'n':>6}{'rps':>7}{'p50':>7}{'p95':>7}{'p99':>7}{'4xx':>6}{'5xx':>6}{'net':>6}")
    groups = defaultdict(list)
    for x in s:
        groups[x[1]].append(x)
    for label, rows in sorted(groups.items(), key=lambda kv: -len(kv[1])):
        l = [r[3] for r in rows]
        c4 = sum(1 for r in rows if 400 <= r[2] < 500)
        c5 = sum(1 for r in rows if r[2] >= 500)
        cn = sum(1 for r in rows if r[2] == 0)
        print(f"{label:<50}{len(rows):>6}{len(rows) / wall:>7.1f}{pct(l, 50):>7.0f}{pct(l, 95):>7.0f}{pct(l, 99):>7.0f}{c4:>6}{c5:>6}{cn:>6}")

    # one line per 10 s so you can see where it starts to bend
    print(f"\n{'time':>6}{'rps':>8}{'p95 ms':>9}{'err %':>8}")
    for start in range(0, int(wall) + 1, 10):
        rows = [x for x in s if start <= x[0] < start + 10]
        if rows:
            print(f"{start:>5}s{len(rows) / 10:>8.1f}{pct([r[3] for r in rows], 95):>9.0f}{sum(1 for r in rows if is_failure(r[2])) / len(rows) * 100:>8.1f}")

    ok = True
    print()
    if err_rate > args.max_error_rate:
        ok = False
        print(f"FAIL  error rate {err_rate:.2f}% > {args.max_error_rate}%")
    if p95 > args.max_p95_ms:
        ok = False
        print(f"FAIL  p95 {p95:.0f} ms > {args.max_p95_ms} ms")
    if ok:
        print(f"PASS  error rate <= {args.max_error_rate}% and p95 <= {args.max_p95_ms} ms")
    summary = {"requests": len(s), "wall_s": wall, "rps": len(s) / wall, "p50": pct(lat, 50), "p95": p95, "p99": pct(lat, 99),
               "error_rate_pct": err_rate, "status": dict(by_status), "peak_memory_mib": peak.get("mem"), "passed": ok}
    return summary, ok


async def main():
    ap = argparse.ArgumentParser(description="Stress test with injected latency (and optional memory monitoring).")
    ap.add_argument("--base-url", default="http://localhost:8080", help="real backend URL (default %(default)s)")
    ap.add_argument("--users", type=int, default=50, help="virtual users at peak")
    ap.add_argument("--duration", type=float, default=60, help="total seconds, including ramp-up")
    ap.add_argument("--ramp", type=float, default=15, help="seconds to bring all users in")
    ap.add_argument("--think-ms", type=float, nargs=2, default=[300, 1500], metavar=("MIN", "MAX"), help="pause between requests per user")
    ap.add_argument("--latency-ms", type=float, default=500, help="added round-trip latency; 0 = no proxy")
    ap.add_argument("--proxy-port", type=int, default=18081, help="local port of the latency proxy")
    ap.add_argument("--accounts", type=int, default=20, help="guest accounts to create/reuse for logged-in traffic")
    ap.add_argument("--password", default="StressPass#123")
    ap.add_argument("--no-writes", action="store_true", help="do not create bookings")
    ap.add_argument("--no-logins", action="store_true", help="skip the login operation")
    ap.add_argument("--timeout", type=float, default=30, help="per-request timeout, seconds")
    ap.add_argument("--container", help="docker container name to sample memory/CPU from")
    ap.add_argument("--max-error-rate", type=float, default=5.0, help="fail above this %% of 5xx/network errors")
    ap.add_argument("--max-p95-ms", type=float, default=5000, help="fail when p95 (including injected latency) is above this")
    ap.add_argument("--report", help="write a JSON summary to this file")
    args = ap.parse_args()

    target = urlparse(args.base_url)
    host, port = target.hostname or "localhost", target.port or (443 if target.scheme == "https" else 80)
    if target.scheme == "https" and args.latency_ms:
        sys.exit("The latency proxy only supports plain http. Use an http:// backend URL or --latency-ms 0.")

    proxy = None
    base = args.base_url
    if args.latency_ms > 0:
        proxy = DelayProxy(args.proxy_port, host, port, args.latency_ms)
        await proxy.start()
        base = f"http://127.0.0.1:{args.proxy_port}"
        print(f"latency proxy on {base} -> {host}:{port}, adding {args.latency_ms:.0f} ms per round trip")

    limits = httpx.Limits(max_connections=max(50, args.users * 2), max_keepalive_connections=max(20, args.users))
    async with httpx.AsyncClient(base_url=base, timeout=args.timeout, limits=limits) as client:
        # quick reachability check before spending time on setup
        try:
            await client.get("/api/public/rooms/room-types")
        except httpx.HTTPError as e:
            sys.exit(f"Backend not reachable at {args.base_url}: {type(e).__name__}. Start it first.")

        m = Metrics()
        world = World(args, client, m)
        print(f"preparing {args.accounts} guest accounts (slow with latency, one-off)...")
        got = await prepare_accounts(world, args.accounts, args.password)
        print(f"  {got}/{args.accounts} accounts ready" + ("  (logged-in operations disabled)" if got == 0 else ""))
        m.samples.clear()
        m.t0 = time.monotonic()

        stop_event = asyncio.Event()
        start = time.monotonic()
        stop_at = start + args.duration
        active = [0]
        peak = {}
        tasks = []
        if args.container:
            tasks.append(asyncio.create_task(watch_container(args.container, peak)))
        tasks.append(asyncio.create_task(progress(world, active, stop_at)))

        async def launch(uid):
            await asyncio.sleep(args.ramp * uid / max(1, args.users))
            active[0] += 1
            try:
                await User(uid, world).run(stop_at, stop_event)
            finally:
                active[0] -= 1

        print(f"running {args.users} users for {args.duration:.0f}s (ramp {args.ramp:.0f}s) - Ctrl+C stops early\n")
        users = [asyncio.create_task(launch(i)) for i in range(args.users)]
        try:
            await asyncio.gather(*users)
        except asyncio.CancelledError:
            pass
        wall = time.monotonic() - start
        for t in tasks:
            t.cancel()

    if proxy:
        await proxy.stop()
    summary, ok = report(m, args, peak, max(wall, 1))
    if args.report:
        with open(args.report, "w") as f:
            json.dump(summary, f, indent=2)
        print(f"summary written to {args.report}")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        sys.exit(130)