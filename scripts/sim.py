#!/usr/bin/env python3
"""
guest_bots.py - three guest "bots" that sign in and wander around the hotel site like real customers.

What they do (random, weighted per personality): browse room types, search availability, create bookings,
read booking history/detail/folio, browse services, order room service for stays that are CHECKED_IN,
look at loyalty, notifications, and try benefits.

What they NEVER do: pay.  Paying endpoints (simulate-deposit, simulate-settlement, the SePay webhook,
settlement, refunds) are hard-blocked in the HTTP layer, so even a code change to an action cannot hit them.
Bookings they create stay in PENDING_DEPOSIT and expire on their own.

Accounts: bots log in as bot_alice / bot_bob / bot_chi. If the account does not exist they self-register
(public registration only ever creates ROLE_CUSTOMER).  Use --accounts to log in as existing guests instead.

    pip install -r requirements.txt
    python guest_bots.py                                   # 3 bots, run until Ctrl+C
    python guest_bots.py --duration 120 --think 0.5 3      # 2 minutes, faster pace
    python guest_bots.py --base-url http://localhost:8080 --accounts guest1:Pass123 guest2:Pass123 guest3:Pass123
"""
import argparse
import asyncio
import random
import re
import signal
import sys
import time
import uuid
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta

import httpx

# --------------------------------------------------------------------------------------
# Safety: the bots must never pay. Anything matching these is refused before it leaves the process.
# --------------------------------------------------------------------------------------
FORBIDDEN_PATH = re.compile(r"(simulate-|webhook|sepay|settle|settlement|cancel-with-refund|/refund|/payments?(/|$))", re.I)


class PaymentBlocked(RuntimeError):
    pass


PERSONAS = {
    # name: (display name, action weights)
    "alice": ("Alice Nguyen", {  # the planner: searches and books
        "room_types": 3, "search_rooms": 8, "create_booking": 6, "history": 4, "booking_detail": 3, "folio": 2,
        "services": 2, "order_service": 2, "my_requests": 1, "loyalty": 2, "notifications": 2, "voucher": 1, "me": 1}),
    "bob": ("Bob Tran", {  # the browser: looks at everything, rarely commits
        "room_types": 8, "search_rooms": 8, "create_booking": 1, "history": 3, "booking_detail": 1, "folio": 1,
        "services": 6, "order_service": 1, "my_requests": 1, "loyalty": 3, "notifications": 3, "voucher": 1, "me": 1}),
    "chi": ("Chi Le", {  # the power user: services, loyalty, notifications
        "room_types": 2, "search_rooms": 3, "create_booking": 2, "history": 4, "booking_detail": 3, "folio": 3,
        "services": 5, "order_service": 6, "my_requests": 4, "loyalty": 6, "redeem": 3, "notifications": 5, "voucher": 1, "me": 1}),
}


def now():
    return datetime.now().strftime("%H:%M:%S")


class Stats:
    def __init__(self):
        self.calls = Counter()          # (METHOD path-template, status) -> count
        self.latency = defaultdict(list)
        self.actions = Counter()
        self.action_fail = Counter()
        self.skipped = Counter()

    def record(self, label, status, ms):
        self.calls[(label, status)] += 1
        self.latency[label].append(ms)


class Bot:
    def __init__(self, key, args, stats, stop):
        self.key = key
        self.display, self.weights = PERSONAS[key]
        self.args = args
        self.stats = stats
        self.stop = stop
        self.token = None
        self.username = None
        self.password = None
        self.bookings = []              # booking codes created by this bot
        self.last_rooms = []            # last availability search result
        self.rng = random.Random(f"{args.seed}-{key}") if args.seed is not None else random.Random()
        self.http = httpx.AsyncClient(base_url=args.base_url, timeout=args.timeout)

    # ----- plumbing ------------------------------------------------------------------
    def log(self, msg):
        print(f"[{now()}] {self.key:<5} {msg}", flush=True)

    async def call(self, method, path, label=None, quiet=False, **kw):
        """One HTTP call. Returns (status_code, data) where data is ApiResponse.data (or None)."""
        if FORBIDDEN_PATH.search(path):
            raise PaymentBlocked(f"refusing to call payment endpoint: {method} {path}")
        headers = kw.pop("headers", {})
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        label = label or f"{method} {path}"
        t0 = time.perf_counter()
        try:
            r = await self.http.request(method, path, headers=headers, **kw)
        except httpx.HTTPError as e:
            ms = (time.perf_counter() - t0) * 1000
            self.stats.record(label, "ERR", ms)
            if not quiet:
                self.log(f"{method} {path} -> network error {type(e).__name__} ({ms:.0f}ms)")
            return 0, None
        ms = (time.perf_counter() - t0) * 1000
        self.stats.record(label, r.status_code, ms)
        data, message = None, ""
        try:
            body = r.json()
            data, message = body.get("data"), body.get("message", "")
        except ValueError:
            pass
        if not quiet:
            extra = f"  {message}" if r.status_code >= 400 and message else ""
            self.log(f"{method} {path} -> {r.status_code} ({ms:.0f}ms){extra}")
        if r.status_code == 401 and self.token and not path.startswith("/api/auth"):
            self.token = None            # token expired / invalid: log in again on the next action
        return r.status_code, data

    # ----- sign in -------------------------------------------------------------------
    async def sign_in(self, username, password):
        self.username, self.password = username, password
        status, data = await self.call("POST", "/api/auth/login", json={"username": username, "password": password})
        if status == 200 and data:
            self.token = data["accessToken"]
            return True
        # not found / wrong password -> try to register a fresh guest account
        status, _ = await self.call("POST", "/api/auth/register", json={
            "username": username, "password": password, "fullName": self.display,
            "email": f"{username}@example.test", "phone": self.phone()})
        if status in (200, 201):
            status, data = await self.call("POST", "/api/auth/login", json={"username": username, "password": password})
            if status == 200 and data:
                self.token = data["accessToken"]
                return True
        self.log(f"could not sign in as '{username}' (wrong password for an existing account?)")
        return False

    async def ensure_token(self):
        if not self.token:
            await self.sign_in(self.username, self.password)
        return bool(self.token)

    def phone(self):
        return "09" + "".join(self.rng.choice("0123456789") for _ in range(8))

    # ----- actions -------------------------------------------------------------------
    async def a_room_types(self):
        await self.call("GET", "/api/public/rooms/room-types")

    async def a_search_rooms(self):
        check_in = date.today() + timedelta(days=self.rng.randint(1, 45))
        nights = self.rng.randint(1, 4)
        body = {"checkInDate": check_in.isoformat(), "checkOutDate": (check_in + timedelta(days=nights)).isoformat(),
                "guestCount": self.rng.randint(1, 3)}
        status, data = await self.call("POST", "/api/public/rooms/available", json=body)
        if status == 200 and isinstance(data, list):
            self.last_rooms = [(r, body) for r in data]

    async def a_create_booking(self):
        if len(self.bookings) >= self.args.max_bookings:
            return self.skip("create_booking (limit reached)")
        if not self.last_rooms:
            await self.a_search_rooms()
        if not self.last_rooms:
            return self.skip("create_booking (no rooms available)")
        room, search = self.rng.choice(self.last_rooms)
        if not await self.ensure_token():
            return
        capacity = (room.get("roomType") or {}).get("capacity") or 2
        body = {"roomId": room["roomId"], "checkInDate": search["checkInDate"], "checkOutDate": search["checkOutDate"],
                "guestCount": max(1, min(search["guestCount"], capacity)), "fullName": self.display, "phone": self.phone(),
                "email": f"{self.username}@example.test", "idType": "CCCD",
                "idNumber": "".join(self.rng.choice("0123456789") for _ in range(12)), "nationality": "Vietnam",
                "note": f"[bot {self.key}] test booking, will not be paid"}
        status, data = await self.call("POST", "/api/public/bookings", json=body,
                                       headers={"Idempotency-Key": str(uuid.uuid4())})
        if status in (200, 201) and data and data.get("bookingCode"):
            self.bookings.append(data["bookingCode"])
            self.log(f"   created booking {data['bookingCode']} (left unpaid on purpose)")
        self.last_rooms = []

    async def a_history(self):
        if await self.ensure_token():
            await self.call("GET", "/api/customer/bookings/history", label="GET /api/customer/bookings/history")

    async def my_history(self):
        if not await self.ensure_token():
            return []
        status, data = await self.call("GET", "/api/customer/bookings/history", quiet=True)
        return data if status == 200 and isinstance(data, list) else []

    async def a_booking_detail(self):
        history = await self.my_history()
        codes = [h["bookingCode"] for h in history if h.get("bookingCode")] or self.bookings
        if not codes:
            return self.skip("booking_detail (no bookings yet)")
        await self.call("GET", f"/api/customer/bookings/history/{self.rng.choice(codes)}", label="GET /api/customer/bookings/history/{code}")

    async def a_folio(self):
        history = await self.my_history()
        codes = [h["bookingCode"] for h in history if h.get("bookingCode")] or self.bookings
        if not codes:
            return self.skip("folio (no bookings yet)")
        await self.call("GET", f"/api/public/bookings/{self.rng.choice(codes)}/folio", label="GET /api/public/bookings/{code}/folio")

    async def a_services(self):
        status, data = await self.call("GET", "/api/public/services")
        if status == 200 and isinstance(data, list):
            self.services = data

    async def a_order_service(self):
        history = await self.my_history()
        staying = [h["bookingCode"] for h in history if h.get("status") == "CHECKED_IN" and h.get("bookingCode")]
        if not staying:
            return self.skip("order_service (no CHECKED_IN stay - only reception can check a guest in)")
        if not getattr(self, "services", None):
            await self.a_services()
        if not getattr(self, "services", None):
            return
        svc = self.rng.choice(self.services)
        await self.call("POST", "/api/public/services/order", json={
            "bookingCode": self.rng.choice(staying), "serviceId": svc["serviceId"],
            "quantity": self.rng.randint(1, 2), "note": f"[bot {self.key}]"})

    async def a_my_requests(self):
        if await self.ensure_token():
            await self.call("GET", "/api/customer/service-requests/my-requests")

    async def a_loyalty(self):
        if not await self.ensure_token():
            return
        for path in self.rng.sample(["/api/customer/loyalty/profile", "/api/customer/loyalty/transactions",
                                     "/api/customer/loyalty/benefits", "/api/customer/loyalty/tiers/benefits"], k=2):
            await self.call("GET", path)

    async def a_redeem(self):
        if not await self.ensure_token():
            return
        status, data = await self.call("GET", "/api/customer/loyalty/benefits", quiet=True)
        if status != 200 or not data:
            return self.skip("redeem (no benefits)")
        benefit = self.rng.choice(data)
        benefit_id = benefit.get("tierBenefitId") or benefit.get("id")
        if benefit_id is None:
            return self.skip("redeem (benefit has no id)")
        body = {"tierBenefitId": benefit_id, "idempotencyKey": uuid.uuid4().hex, "note": f"[bot {self.key}]"}
        history = await self.my_history()
        staying = [h["bookingCode"] for h in history if h.get("status") == "CHECKED_IN"]
        if staying:
            body["bookingCode"] = self.rng.choice(staying)
        await self.call("POST", "/api/customer/loyalty/redeem", json=body)

    async def a_notifications(self):
        if not await self.ensure_token():
            return
        await self.call("GET", "/api/notifications/unread-count")
        status, data = await self.call("GET", "/api/notifications", params={"page": 0, "size": 20})
        if self.rng.random() < 0.3:
            await self.call("PATCH", "/api/notifications/read-all")

    async def a_voucher(self):
        # Only *checks* a code against a made-up amount (that is not paying). Unknown code -> 4xx is expected.
        code = self.args.voucher_code or f"BOT{self.rng.randint(100, 999)}"
        await self.call("POST", "/api/public/vouchers/apply", json={"code": code, "orderAmount": 1500000})

    async def a_me(self):
        if await self.ensure_token():
            await self.call("GET", "/api/auth/me")

    def skip(self, why):
        self.stats.skipped[why] += 1
        self.log(f"   (skipped {why})")

    # ----- main loop -----------------------------------------------------------------
    async def run(self, deadline):
        actions = {n[2:]: getattr(self, n) for n in dir(self) if n.startswith("a_")}
        names = [n for n in self.weights if n in actions]
        weights = [self.weights[n] for n in names]
        while not self.stop.is_set() and (deadline is None or time.monotonic() < deadline):
            name = self.rng.choices(names, weights)[0]
            self.stats.actions[name] += 1
            try:
                await actions[name]()
            except PaymentBlocked as e:
                self.log(f"BLOCKED: {e}")
            except Exception as e:  # keep the bot alive no matter what
                self.stats.action_fail[name] += 1
                self.log(f"action '{name}' crashed: {type(e).__name__}: {e}")
            try:
                await asyncio.wait_for(self.stop.wait(), timeout=self.rng.uniform(*self.args.think))
            except asyncio.TimeoutError:
                pass
        await self.http.aclose()


def pct(values, p):
    if not values:
        return 0.0
    s = sorted(values)
    return s[min(len(s) - 1, int(round((p / 100) * (len(s) - 1))))]


def print_summary(stats, started):
    print("\n" + "=" * 92)
    print(f"Bots finished after {time.monotonic() - started:.0f}s")
    print("=" * 92)
    print("\nActions performed:")
    for name, n in stats.actions.most_common():
        fails = stats.action_fail[name]
        print(f"  {name:<16}{n:>5}" + (f"   ({fails} crashed)" if fails else ""))
    if stats.skipped:
        print("\nSkipped (nothing to act on yet):")
        for why, n in stats.skipped.most_common():
            print(f"  {why:<70}{n:>4}")
    print(f"\n{'Request':<56}{'n':>5}{'2xx':>5}{'4xx':>5}{'5xx':>5}{'err':>5}{'p50ms':>8}{'p95ms':>8}")
    for label in sorted(stats.latency):
        by = Counter()
        for (lab, st), n in stats.calls.items():
            if lab == label:
                by["err" if st == "ERR" else f"{st // 100}xx"] += n
        lat = stats.latency[label]
        print(f"{label:<56}{len(lat):>5}{by['2xx']:>5}{by['4xx']:>5}{by['5xx']:>5}{by['err']:>5}{pct(lat, 50):>8.0f}{pct(lat, 95):>8.0f}")
    total5 = sum(n for (_, st), n in stats.calls.items() if st != "ERR" and st >= 500)
    totale = sum(n for (_, st), n in stats.calls.items() if st == "ERR")
    print(f"\nServer errors (5xx): {total5}   Network errors: {totale}")
    print("Reminder: no payment endpoint was called; bookings created by the bots are still PENDING_DEPOSIT.\n")


async def main():
    ap = argparse.ArgumentParser(description="Three guest bots that use the hotel site (and never pay).")
    ap.add_argument("--base-url", default="http://localhost:8080", help="backend URL (default %(default)s)")
    ap.add_argument("--duration", type=float, default=0, help="seconds to run; 0 = until Ctrl+C")
    ap.add_argument("--think", type=float, nargs=2, default=[1.0, 4.0], metavar=("MIN", "MAX"), help="pause between actions, seconds")
    ap.add_argument("--password", default="BotPass#123", help="password for auto-created bot accounts")
    ap.add_argument("--accounts", nargs=3, metavar="USER:PASS", help="log in as these 3 existing guest accounts instead")
    ap.add_argument("--max-bookings", type=int, default=3, help="max bookings each bot creates (they stay unpaid)")
    ap.add_argument("--voucher-code", default="", help="a real voucher code to try (optional)")
    ap.add_argument("--timeout", type=float, default=20.0, help="HTTP timeout, seconds")
    ap.add_argument("--seed", type=int, default=None, help="make the random choices repeatable")
    args = ap.parse_args()

    stats, stop = Stats(), asyncio.Event()
    started = time.monotonic()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop.set)
        except NotImplementedError:      # Windows
            signal.signal(sig, lambda *_: loop.call_soon_threadsafe(stop.set))

    bots = [Bot(k, args, stats, stop) for k in PERSONAS]
    if args.accounts:
        creds = [a.split(":", 1) for a in args.accounts]
    else:
        creds = [[f"bot_{k}", args.password] for k in PERSONAS]
    print(f"[{now()}] target {args.base_url} - bots: {', '.join(c[0] for c in creds)} - payments are blocked in code")

    ready = await asyncio.gather(*(b.sign_in(u, p) for b, (u, p) in zip(bots, creds)))
    live = [b for b, ok in zip(bots, ready) if ok]
    if not live:
        print("No bot could sign in - is the backend running at that URL?")
        sys.exit(1)
    deadline = time.monotonic() + args.duration if args.duration else None
    print(f"[{now()}] {len(live)} bot(s) running" + (f" for {args.duration:.0f}s" if deadline else " - press Ctrl+C to stop"))
    await asyncio.gather(*(b.run(deadline) for b in live))
    print_summary(stats, started)


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass