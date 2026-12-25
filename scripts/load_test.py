#!/usr/bin/env python3
"""Bounded load check of browsing, mock checkout and live support (SCRUM-250, requirement 18).

It registers its own accounts, buys and cancels orders, changes the stock of three products and writes chats. Run it
only against a disposable local server (see docs/verification/load-test.md). It is not a capacity measurement.

Every virtual user connects from its own loopback address (127.x.y.z), so the per-address rate limits apply to each
user the way they would to separate customers. This needs Linux (Windows: WSL), where all of 127/8 is loopback.
"""
import argparse
import asyncio
from collections import Counter, defaultdict
import json
import platform
import random
import secrets
import subprocess
import time
import uuid
from urllib.parse import urlparse

import aiohttp

PASSWORD = "Load-Test-" + secrets.token_hex(8)
MIX = {"browser": 36, "buyer": 16, "chatter": 8, "agent": 4}
REQUEST_TIMEOUT = 15          # seconds; a timeout is an error and is not retried
HOT_STOCK = 25                # units of each contested product, low enough to sell out
END = "\x1e"

stats = defaultdict(list)     # operation -> latencies in ms
outcomes = Counter()          # (operation, status)
problems = []                 # unexpected answers and broken invariants


def check(condition, message):
    if not condition:
        problems.append(message)


class User:
    def __init__(self, base, number):
        self.base, self.number = base, number
        self.session = None

    async def __aenter__(self):
        address = f"127.{1 + self.number // 250}.{random.randint(1, 250)}.{1 + self.number % 250}"
        self.session = aiohttp.ClientSession(
            connector=aiohttp.TCPConnector(local_addr=(address, 0)),
            cookie_jar=aiohttp.CookieJar(unsafe=True),
            timeout=aiohttp.ClientTimeout(total=REQUEST_TIMEOUT))
        return self

    async def __aexit__(self, *error):
        await self.session.close()

    async def call(self, operation, method, path, body=None, expect=(200,), allowed=()):
        """Returns (status, json). 'allowed' statuses are expected refusals, counted but not errors."""
        headers = {}
        if method != "GET":
            async with self.session.get(self.base + "/api/auth/csrf") as response:
                headers["X-CSRF-TOKEN"] = (await response.json())["token"]
        started = time.perf_counter()
        try:
            async with self.session.request(method, self.base + path, json=body, headers=headers) as response:
                text = await response.text()
                status = response.status
        except (aiohttp.ClientError, asyncio.TimeoutError) as error:
            outcomes[(operation, type(error).__name__)] += 1
            problems.append(f"{operation}: {type(error).__name__}")
            return None, None
        stats[operation].append((time.perf_counter() - started) * 1000)
        outcomes[(operation, status)] += 1
        if status not in expect and status not in allowed:
            problems.append(f"{operation}: HTTP {status}")
        return status, json.loads(text) if text and text[0] in "[{" else None

    async def register(self, role_name):
        self.email = f"load-{role_name}-{self.number}-{secrets.token_hex(4)}@example.test"
        await self.call("register", "POST", "/api/auth/register", {
            "name": f"Load {self.number}", "email": self.email, "taxId": "10000000146",
            "homeAddress": "Load test address", "password": PASSWORD}, expect=(201,))

    async def login(self):
        await self.call("login", "POST", "/api/auth/login", {"email": self.email, "password": PASSWORD})


class Hub:
    """The JSON hub protocol over a WebSocket: one reader, completions matched by invocation id."""

    def __init__(self, user):
        self.user, self.calls, self.waiting = user, 0, {}

    async def __aenter__(self):
        url = self.user.base.replace("http", "ws", 1) + "/hubs/support"
        self.socket = await self.user.session.ws_connect(url)
        await self.socket.send_str(json.dumps({"protocol": "json", "version": 1}) + END)
        await self.socket.receive_str(timeout=REQUEST_TIMEOUT)
        self.reader = asyncio.create_task(self.read())
        return self

    async def __aexit__(self, *error):
        self.reader.cancel()
        await self.socket.close()

    async def read(self):
        async for frame in self.socket:
            if frame.type != aiohttp.WSMsgType.TEXT:
                break
            for raw in frame.data.split(END):
                if raw:
                    record = json.loads(raw)
                    if record.get("type") == 3:
                        future = self.waiting.pop(record["invocationId"], None)
                        if future and not future.done():
                            future.set_result(record)

    async def call(self, target, *arguments, allowed=()):
        self.calls += 1
        key = str(self.calls)
        future = asyncio.get_running_loop().create_future()
        self.waiting[key] = future
        operation = f"hub {target}"
        started = time.perf_counter()
        try:
            await self.socket.send_str(json.dumps(
                {"type": 1, "invocationId": key, "target": target, "arguments": list(arguments)}) + END)
            record = await asyncio.wait_for(future, REQUEST_TIMEOUT)
        except (aiohttp.ClientError, ConnectionError, asyncio.TimeoutError) as error:
            outcomes[(operation, type(error).__name__)] += 1
            problems.append(f"{operation}: {type(error).__name__}")
            return None, None
        stats[operation].append((time.perf_counter() - started) * 1000)
        error = record.get("error")
        status = 200
        if error:
            status = next((code for code in (400, 401, 403, 404, 409) if f"{code}:" in error), 500)
        outcomes[(operation, status)] += 1
        if status != 200 and status not in allowed:
            problems.append(f"{operation}: {status}")
        return status, record.get("result")


async def browse(user, stop, products):
    while time.monotonic() < stop:
        await user.call("list products", "GET", f"/api/products?page={random.randint(1, 3)}&pageSize=24")
        await user.call("search", "GET", f"/api/products?search={random.choice(['phone', 'charger', 'laptop', 'tv'])}")
        await user.call("product detail", "GET", f"/api/products/{random.choice(products)}")
        await user.call("categories", "GET", "/api/categories")
        await asyncio.sleep(random.uniform(0.2, 1.0))


async def buy(user, stop, hot, ledger):
    while time.monotonic() < stop:
        await asyncio.sleep(random.uniform(0.2, 1.0))
        status, cart = await user.call("add to cart", "POST", "/api/cart/items",
                                       {"productId": random.choice(hot), "quantity": 1}, allowed=(409,))
        if status != 200:
            status, cart = await user.call("read cart", "GET", "/api/cart")
            if not cart or not cart.get("items"):
                continue
        status, quote = await user.call("quote", "GET", "/api/customer/checkout", allowed=(409,))
        if status != 200:
            for line in cart.get("items", []):   # a sold-out line blocks the cart; empty it
                await user.call("remove line", "DELETE", f"/api/cart/items/{line['productId']}", expect=(200, 204))
            continue
        order = {"cartId": quote["cartId"], "idempotencyKey": str(uuid.uuid4()), "quoteToken": quote["quoteToken"],
                 "payment": {"number": "4242424242424242", "expiryMonth": 12,
                             "expiryYear": time.gmtime().tm_year + 1, "securityCode": "123"}}
        status, receipt = await user.call("checkout", "POST", "/api/customer/checkout", order,
                                          expect=(201,), allowed=(409,))
        if status != 201:
            continue
        ledger[receipt["orderId"]] = {"user": user, "items": quote["items"], "cancelled": False}
        replay_status, replay = await user.call("checkout replay", "POST", "/api/customer/checkout", order)
        check(replay_status == 200 and replay["orderId"] == receipt["orderId"], "a replayed checkout made a new order")
        if random.random() < 0.25:
            path = f"/api/customer/orders/{receipt['orderId']}/cancel"
            first_status, first = await user.call("cancel", "POST", path, {})
            again_status, again = await user.call("cancel replay", "POST", path, {})
            if first_status == 200:
                ledger[receipt["orderId"]]["cancelled"] = True
                check(again_status == 200 and again["alreadyCancelled"], "a repeated cancel changed something")


async def chat(user, stop, chats):
    status, view = await user.call("start chat", "POST", "/api/chat/conversations", {}, expect=(201,))
    if status != 201:
        return
    sent = chats[view["id"]] = {"user": user, "messages": []}
    async with Hub(user) as hub:
        await hub.call("Join", view["id"])
        while time.monotonic() < stop:
            text = f"customer {user.number} #{len(sent['messages'])}"
            status, message = await hub.call("Send", view["id"], text)
            if status == 200:
                sent["messages"].append(message["id"])
            await asyncio.sleep(1)


async def support(user, stop, chats):
    async with Hub(user) as hub:
        mine = []
        while time.monotonic() < stop:
            status, queue = await hub.call("Queue", 0)
            for waiting in queue or []:
                if len(mine) >= 3:
                    break
                claimed, _ = await hub.call("Claim", waiting["id"], allowed=(409,))
                if claimed == 200:
                    mine.append(waiting["id"])
            for chat_id in mine:
                status, message = await hub.call("Send", chat_id, f"agent {user.number}")
                if status == 200 and chat_id in chats:
                    chats[chat_id]["messages"].append(message["id"])
                await hub.call("CustomerContext", chat_id)
            await asyncio.sleep(1)


async def stock_of(user, product):
    status, detail = await user.call("product detail", "GET", f"/api/products/{product}")
    return detail["stockQuantity"]


async def run(args):
    users = []
    number = 0
    for role, count in MIX.items():
        for _ in range(count):
            number += 1
            users.append((role, User(args.url.rstrip("/"), number)))
    manager = User(args.url.rstrip("/"), 200)
    for _, user in users:
        await user.__aenter__()
    await manager.__aenter__()
    try:
        # Setup: accounts, roles and the stock of the contested products.
        await asyncio.gather(*(u.register(r) for r, u in users if r in ("buyer", "agent")))
        await manager.register("manager")
        for user, role in [(manager, "ProductManager")] + [(u, "SupportAgent") for r, u in users if r == "agent"]:
            subprocess.run(["dotnet", args.operator_assembly, "--set-role", user.email, role],
                           check=True, capture_output=True)
        await manager.login()
        await asyncio.gather(*(u.login() for r, u in users if r in ("buyer", "agent")))
        status, page = await manager.call("list products", "GET", "/api/products?pageSize=24")
        products = [item["id"] for item in page["items"]]
        hot = products[:3]
        for product in hot:
            await manager.call("set stock", "PUT", f"/api/product-management/products/{product}/stock",
                               {"quantity": HOT_STOCK, "expectedQuantity": await stock_of(manager, product)})
        if problems:
            raise SystemExit(f"Setup failed: {Counter(problems).most_common(5)}")
        stats.clear()
        outcomes.clear()

        ledger, chats = {}, {}
        started = time.monotonic()
        stop = started + args.duration
        jobs = {"browser": lambda u: browse(u, stop, products), "buyer": lambda u: buy(u, stop, hot, ledger),
                "chatter": lambda u: chat(u, stop, chats), "agent": lambda u: support(u, stop, chats)}
        finished = await asyncio.gather(*(jobs[r](u) for r, u in users), return_exceptions=True)
        problems.extend(f"a virtual user stopped: {e!r}" for e in finished if isinstance(e, BaseException))
        elapsed = time.monotonic() - started
        load_requests = sum(outcomes.values())

        # Invariants, read back through the public API.
        for product in hot:
            sold = sum(line["quantity"] for order in ledger.values() if not order["cancelled"]
                       for line in order["items"] if line["productId"] == product)
            left = await stock_of(manager, product)
            check(left == HOT_STOCK - sold and left >= 0, f"product {product}: {left} left, {sold} sold of {HOT_STOCK}")
        for role, user in users:
            if role != "buyer":
                continue
            expected = {key for key, order in ledger.items() if order["user"] is user}
            found, invoices, before = [], [], ""
            while before is not None:
                _, page = await user.call("history", "GET", f"/api/customer/orders{before}")
                found += [order["orderId"] for order in page["orders"]]
                before = f"?beforeId={page['nextBeforeId']}" if page.get("nextBeforeId") else None
            check(sorted(found) == sorted(expected), f"buyer {user.number}: orders differ from the receipts")
            for order_id in found:
                _, receipt = await user.call("receipt", "GET", f"/api/customer/orders/{order_id}")
                invoices.append(receipt.get("invoiceUrl"))
                cancelled = ledger.get(order_id, {}).get("cancelled")
                check((receipt["paymentStatus"] == "Refunded") == cancelled, f"order {order_id}: wrong refund state")
            check(len(invoices) == len(set(invoices)), f"buyer {user.number}: an invoice is shared by two orders")
        for chat_id, record in chats.items():
            async with Hub(record["user"]) as hub:
                seen, after = [], 0
                while after is not None:
                    _, page = await hub.call("History", chat_id, after)
                    seen += [message["id"] for message in page["messages"]]
                    after = page.get("nextAfterId")
            check(sorted(seen) == sorted(record["messages"]), f"chat {chat_id}: history differs from what was sent")

        report(args, elapsed, load_requests, ledger, chats)
    finally:
        for _, user in users:
            await user.__aexit__()
        await manager.__aexit__()


def percentile(values, share):
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, int(share * len(ordered)))]


def report(args, elapsed, load_requests, ledger, chats):
    print(f"Environment: {platform.system()} {platform.machine()}, Python {platform.python_version()}, {args.url}")
    print(f"Virtual users: {sum(MIX.values())} {MIX}; duration {elapsed:.0f} s; timeout {REQUEST_TIMEOUT} s; no retries")
    print(f"Requests during the load: {load_requests}; orders {len(ledger)} "
          f"({sum(o['cancelled'] for o in ledger.values())} cancelled); chats {len(chats)}; "
          f"chat messages {sum(len(c['messages']) for c in chats.values())}")
    print(f"\n{'operation':20} {'count':>6} {'p50 ms':>8} {'p95 ms':>8}  statuses")
    for operation in sorted(stats):
        statuses = {s: n for (o, s), n in sorted(outcomes.items(), key=str) if o == operation}
        print(f"{operation:20} {len(stats[operation]):6} {percentile(stats[operation], .5):8.0f} "
              f"{percentile(stats[operation], .95):8.0f}  {statuses}")
    everything = [value for values in stats.values() for value in values]
    print(f"{'all':20} {len(everything):6} {percentile(everything, .5):8.0f} {percentile(everything, .95):8.0f}")
    codes = Counter()
    for (_, status), count in outcomes.items():
        codes[status] += count
    print(f"\nExpected refusals: 409 {codes[409]}, 429 {codes[429]}. "
          f"5xx: {sum(n for s, n in codes.items() if isinstance(s, int) and s >= 500)}")
    print(f"Problems: {len(problems)}")
    for text, count in Counter(problems).most_common(15):
        print(f"  {count} x {text}")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--url", default="http://127.0.0.1:5200")
    parser.add_argument("--operator-assembly", required=True, help="OnlineStore.dll with the server's settings in the environment")
    parser.add_argument("--duration", type=int, default=60, choices=range(10, 601), metavar="10..600")
    parser.add_argument("--disposable-database", action="store_true", required=True,
                        help="confirm that the server's database can be thrown away afterwards")
    args = parser.parse_args()
    if urlparse(args.url).hostname not in ("127.0.0.1", "localhost"):
        parser.error("the load check only runs against a local server")
    asyncio.run(run(args))
    raise SystemExit(1 if problems else 0)


if __name__ == "__main__":
    main()
