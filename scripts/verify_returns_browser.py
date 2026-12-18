#!/usr/bin/env python3
"""Exercise wishlist discounts, partial returns and refund-aware reporting against a disposable local server.

The check registers its own accounts, buys real seeded stock and reads the disposable Mailpit inbox. Never run it
against the demonstration database.
"""
import argparse
from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
import json
import os
from pathlib import Path
import secrets
import subprocess
import time
from urllib.parse import quote, urlparse
from urllib.request import urlopen
import uuid

from playwright.sync_api import expect, sync_playwright

WISHLIST_SUBJECT = "A product on your wishlist is on sale"
REFUND_SUBJECT = "Your return was approved"


def money(value):
    return Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def inbox(smtp_url, recipient, subject):
    """Messages in the disposable inbox that were sent to one recipient with one subject."""
    with urlopen(smtp_url.rstrip("/") + "/api/v1/messages?limit=500", timeout=10) as response:
        messages = json.load(response)["messages"]
    return [m for m in messages if m["Subject"] == subject and any(to["Address"] == recipient for to in m["To"])]


def wait_for_mail(smtp_url, recipient, subject, seconds=60):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        found = inbox(smtp_url, recipient, subject)
        if found:
            return found
        time.sleep(1)
    return []


def message_text(smtp_url, message):
    with urlopen(smtp_url.rstrip("/") + "/api/v1/message/" + message["ID"], timeout=10) as response:
        return json.load(response)["Text"]


def verify(url, assembly, executable=None, smtp_url=None):
    if urlparse(url).hostname not in ("localhost", "127.0.0.1"):
        raise ValueError("Returns verification is restricted to a disposable local server.")
    if not smtp_url or urlparse(smtp_url).hostname not in ("localhost", "127.0.0.1"):
        raise ValueError("Supply the disposable local Mailpit API with --smtp-api-url.")
    url = url.rstrip("/")
    assembly = Path(assembly).resolve()
    if not assembly.is_file():
        raise ValueError("Supply the published OnlineStore.dll for the trusted role-assignment fixture.")
    suffix = uuid.uuid4().hex[:12]
    password = secrets.token_urlsafe(24)
    emails = {name: f"{name}-{suffix}@example.com" for name in ("buyer", "other", "sales", "pm")}
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, **({"executable_path": executable} if executable else {}))
        contexts = {name: browser.new_context(viewport={"width": 1280, "height": 900}) for name in emails}

        def post(who, path, body=None):
            context = contexts[who]
            for attempt in range(2):
                token = context.request.get(url + "/api/auth/csrf").json()["token"]
                response = context.request.post(url + path, data=body if body is not None else {},
                                                headers={"X-CSRF-TOKEN": token})
                if response.status != 429 or attempt:
                    return response
                time.sleep(61)

        def get(who, path):
            return contexts[who].request.get(url + path)

        try:
            for who in emails:
                response = post(who, "/api/auth/register", {
                    "name": f"{who} Returns", "email": emails[who], "taxId": "10000000146",
                    "homeAddress": "Returns check address", "password": password})
                assert response.status == 201, f"Fixture registration failed for {who}."
            for who, role in (("sales", "SalesManager"), ("pm", "ProductManager")):
                subprocess.run(["dotnet", str(assembly), "--set-role", emails[who], role], cwd=assembly.parent,
                               env=os.environ.copy(), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
            for who in emails:
                assert post(who, "/api/auth/login", {"email": emails[who], "password": password}).status == 200

            products = get("buyer", "/api/products").json()
            x, y = [p for p in products if p["stockQuantity"] >= 6 and p["price"] > 0
                    and p.get("listPrice", p["price"]) == p["price"]][:2]
            print(f"INFO: using products {x['id']} (discounted) and {y['id']} (cancellation checks)")

            def report():
                now = datetime.now(timezone.utc)
                start = (now - timedelta(days=2)).strftime("%Y-%m-%dT%H:%M:%SZ")
                end = (now + timedelta(days=2)).strftime("%Y-%m-%dT%H:%M:%SZ")
                response = get("sales", f"/api/sales/reports/profit?from={quote(start)}&to={quote(end)}")
                assert response.status == 200, response.status
                data = response.json()
                return money(data["revenue"]), money(data["cost"]), money(data["profit"])

            def stock(product):
                return next(p for p in get("buyer", "/api/products").json() if p["id"] == product["id"])["stockQuantity"]

            def buy(product, quantity):
                for item in get("buyer", "/api/cart").json()["items"]:
                    contexts["buyer"].request.delete(url + f'/api/cart/items/{item["productId"]}',
                                                     headers={"X-CSRF-TOKEN": get("buyer", "/api/auth/csrf").json()["token"]})
                assert post("buyer", "/api/cart/items", {"productId": product["id"], "quantity": quantity}).status == 200
                quote_ = get("buyer", "/api/customer/checkout").json()
                response = post("buyer", "/api/customer/checkout", {
                    "cartId": quote_["cartId"], "idempotencyKey": str(uuid.uuid4()), "quoteToken": quote_["quoteToken"],
                    "payment": {"number": "4242424242424242", "expiryMonth": 12,
                                "expiryYear": datetime.now().year + 1, "securityCode": "123"}})
                assert response.status == 201, response.text()
                return response.json()["orderId"], quote_

            def delivery_of(order):
                after = 0
                while True:
                    page = get("pm", f"/api/product-management/deliveries?afterId={after}").json()
                    for item in page["items"]:
                        if item["orderId"] == order:
                            return item
                    if not page.get("nextAfterId"):
                        raise AssertionError("The delivery of the order was not listed.")
                    after = page["nextAfterId"]

            def advance(order, status):
                delivery = delivery_of(order)
                response = post("pm", f'/api/product-management/deliveries/{delivery["id"]}/status',
                                {"status": status, "version": delivery["version"]})
                assert response.status == 200, response.text()

            before = report()

            # 1. Wishlist, then a SalesManager discount: one consistent price everywhere and one email for the wishlisted buyer.
            assert post("buyer", f'/api/customer/wishlist/{x["id"]}').status == 204
            now = datetime.now(timezone.utc)
            created = post("sales", "/api/sales/discounts", {
                "name": f"Returns check {suffix}", "rate": 0.2,
                "startsAt": (now - timedelta(minutes=2)).isoformat(), "endsAt": (now + timedelta(days=1)).isoformat(),
                "productIds": [x["id"]]})
            assert created.status == 201, created.text()
            price = money(Decimal(str(x["price"])) * Decimal("0.8"))
            shown = next(p for p in get("buyer", "/api/products").json() if p["id"] == x["id"])
            assert money(shown["price"]) == price and money(shown["listPrice"]) == money(x["price"]), "Catalog price after the discount."
            assert post("buyer", "/api/cart/items", {"productId": x["id"], "quantity": 1}).status == 200
            cart_line = next(i for i in get("buyer", "/api/cart").json()["items"] if i["productId"] == x["id"])
            quote_line = next(i for i in get("buyer", "/api/customer/checkout").json()["items"] if i["productId"] == x["id"])
            assert money(cart_line["unitPrice"]) == price == money(quote_line["unitPrice"]), "Cart and checkout prices differ."
            mail = wait_for_mail(smtp_url, emails["buyer"], WISHLIST_SUBJECT)
            assert len(mail) == 1, "The wishlisted buyer must receive exactly one discount email."
            assert x["name"] in message_text(smtp_url, mail[0])
            assert not inbox(smtp_url, emails["other"], WISHLIST_SUBJECT), "A customer without the product got the email."
            print("PASS: wishlist → SalesManager discount → equal catalog/cart/checkout price → one email only for the wishlist owner")

            # 2. Delivered discounted order, then a partial return.
            stock_before = stock(x)
            order, _ = buy(x, 2)
            assert stock(x) == stock_before - 2
            advance(order, "InTransit")
            advance(order, "Delivered")
            assert get("other", f"/api/customer/orders/{order}").status == 404, "Another customer must not see the order."
            assert post("other", f"/api/customer/orders/{order}/returns", {"productId": x["id"], "quantity": 1}).status == 404
            assert get("buyer", "/api/sales/returns").status == 403
            assert get("buyer", "/api/product-management/deliveries").status == 403
            assert get("sales", "/api/product-management/deliveries").status == 403
            assert post("buyer", f"/api/customer/orders/{order}/returns", {"productId": x["id"], "quantity": 3}).status == 400
            requested = post("buyer", f"/api/customer/orders/{order}/returns", {"productId": x["id"], "quantity": 1, "reason": "Too big"})
            assert requested.status == 201, requested.text()
            request = requested.json()
            assert request["status"] == "Requested" and money(request["unitPrice"]) == price
            assert money(request["refundAmount"]) == price and money(request["listUnitPrice"]) == money(x["price"])
            assert stock(x) == stock_before - 2, "Stock must not move before the SalesManager decides."
            print("PASS: a delivered discounted order accepts one partial return request; nothing is refunded or restocked yet")

            # 3. The SalesManager approves in the admin panel; the customer's order page follows.
            buyer_page = contexts["buyer"].new_page()
            sales_page = contexts["sales"].new_page()
            errors = []
            for page in (buyer_page, sales_page):
                page.on("pageerror", lambda error: errors.append(str(error)))
            buyer_page.goto(url + "/orders")
            expect(buyer_page.get_by_text("Return requested", exact=False).first).to_be_visible()
            sales_page.goto(url + "/manage/returns")
            row = sales_page.locator("tr, li, article").filter(has=sales_page.get_by_text(x["name"], exact=False)).filter(
                has=sales_page.get_by_role("button", name="Approve")).first
            expect(row).to_be_visible()
            # SCRUM-239: Approve opens a receipt confirmation. Cancelling sends nothing, and the refund button stays
            # disabled until the manager ticks that the product was physically received.
            row.get_by_role("button", name="Approve").click()
            dialog = sales_page.locator("dialog[open]")
            expect(dialog).to_contain_text(x["name"])
            confirm = dialog.get_by_role("button", name="Approve and refund")
            expect(confirm).to_be_disabled()
            dialog.get_by_role("button", name="Cancel").click()
            expect(sales_page.locator("dialog[open]")).to_have_count(0)
            time.sleep(1)
            assert stock(x) == stock_before - 2, "Cancelling the confirmation must not restock."
            row.get_by_role("button", name="Approve").click()
            dialog = sales_page.locator("dialog[open]")
            confirm = dialog.get_by_role("button", name="Approve and refund")
            expect(confirm).to_be_disabled()
            dialog.get_by_label("I confirm the returned product has been physically received.").check()
            expect(confirm).to_be_enabled()
            confirm.click()
            deadline = time.monotonic() + 15
            while stock(x) != stock_before - 1 and time.monotonic() < deadline:
                time.sleep(0.5)
            assert stock(x) == stock_before - 1, "Approval must restore exactly one unit."
            buyer_page.reload()
            expect(buyer_page.get_by_text("Refunded", exact=False).first).to_be_visible()
            print("PASS: the approval needs the receipt confirmation; then it restores one unit and the customer's order shows the refund")

            # 4. The approval is idempotent and the refund email arrives once with the paid price.
            same = post("sales", f'/api/sales/returns/{request["id"]}/approve')
            assert same.status == 200 and same.json()["alreadyDecided"] is True
            assert post("sales", f'/api/sales/returns/{request["id"]}/reject', {}).status == 409
            assert stock(x) == stock_before - 1, "A second approval restocked again."
            refund = wait_for_mail(smtp_url, emails["buyer"], REFUND_SUBJECT)
            assert len(refund) == 1, "The refund must produce exactly one email."
            assert f"{price:.2f} TRY" in message_text(smtp_url, refund[0]), "The email must state the price that was paid."
            time.sleep(12)
            assert len(inbox(smtp_url, emails["buyer"], REFUND_SUBJECT)) == 1, "The refund email was sent twice."
            print("PASS: repeated approval changes nothing; one refund email states the discounted amount paid")

            # 5. Cancellation of a Processing order, and a refused cancellation of an InTransit one.
            y_before = stock(y)
            cancelled_order, _ = buy(y, 1)
            assert stock(y) == y_before - 1
            cancel = post("buyer", f"/api/customer/orders/{cancelled_order}/cancel")
            assert cancel.status == 200, cancel.text()
            assert stock(y) == y_before, "Cancelling a Processing order must restock it."
            kept_order, _ = buy(y, 1)
            advance(kept_order, "InTransit")
            assert post("buyer", f"/api/customer/orders/{kept_order}/cancel").status == 409
            print("PASS: a Processing order cancels and restocks; an InTransit order refuses cancellation")

            # 6. The report counts the completed refund and the cancellation once.
            revenue, cost, profit = report()
            # Order 1: two units paid, one refunded. Cancelled order: paid and refunded. Kept order: one unit of y.
            expected_revenue = price * 2 - price + money(y["price"])
            assert revenue - before[0] == expected_revenue, f"Revenue moved by {revenue - before[0]}, expected {expected_revenue}."
            assert profit == revenue - cost, "Profit must equal revenue minus cost."
            assert cost > before[1], "Cost must grow with the goods that stayed sold."
            assert report() == (revenue, cost, profit), "A repeated read changed the report."
            assert not errors, errors
            print("PASS: revenue and profit subtract the completed refund and the cancelled order exactly once")
        finally:
            browser.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:5200")
    parser.add_argument("--operator-assembly", required=True)
    parser.add_argument("--browser-executable")
    parser.add_argument("--smtp-api-url", required=True, help="disposable Mailpit API")
    args = parser.parse_args()
    verify(args.url, args.operator_assembly, args.browser_executable, args.smtp_api_url)


if __name__ == "__main__":
    main()
