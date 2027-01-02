#!/usr/bin/env python3
"""Exercise wishlist discounts, partial returns and refund-aware reporting against a disposable local server.

The check registers its own accounts, buys real seeded stock and reads the disposable Mailpit inbox. For the sales
Overview (SCRUM-249) it also adds two products through the product manager's screen, one with a cost and one without,
and moves the dates of its OWN payments and refunds to an old, empty range with SQL: a sale cannot be made one
microsecond before midnight on demand. Last (SCRUM-246) it follows one discounted order on every screen that shows it and
then moves that order's purchase date 31 days back with SQL to check the end of the return window. Nothing else is written
with SQL. Never run it against the demonstration database.
"""
import argparse
from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
import json
import os
from pathlib import Path
import random
import re
import secrets
import subprocess
import time
from urllib.parse import quote, urlparse
from urllib.request import urlopen
import uuid

from playwright.sync_api import expect, sync_playwright

from verify_invoices_browser import lira, open_database, pdf_text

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


def keys_of(value):
    """Every key in a JSON answer, at any depth."""
    if isinstance(value, dict):
        return set(value) | {key for item in value.values() for key in keys_of(item)}
    return {key for item in value for key in keys_of(item)} if isinstance(value, list) else set()


def verify(url, assembly, change_one, executable=None, smtp_url=None):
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
            history = buyer_page.locator(".return-history")
            summary = history.locator("summary")
            summary.click()
            expect(history).to_contain_text(x["name"])
            expect(history).to_contain_text("Approved")
            expect(history).to_contain_text(f"Refunded {lira(price)}")
            assert get("other", "/api/customer/returns").json()["items"] == []

            # The second unit is rejected. The amount of the first refund must still appear only once.
            second = post("buyer", f"/api/customer/orders/{order}/returns", {"productId": x["id"], "quantity": 1})
            assert second.status == 201
            declined = post("sales", f'/api/sales/returns/{second.json()["id"]}/reject', {"note": "Package incomplete"})
            assert declined.status == 200
            summary.click()
            expect(history.locator("li")).to_have_count(0)
            summary.click()
            rejected = history.locator("li").filter(has_text="Rejected")
            expect(rejected).to_contain_text("Package incomplete")
            expect(rejected).not_to_contain_text("Refunded")
            expect(history.locator("li").filter(has_text="Refunded")).to_have_count(1)
            print("PASS: customer history shows the paid refund and separate rejection, hidden from another account")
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
            print("PASS: revenue and profit subtract the completed refund and the cancelled order exactly once")
            verify_overview(browser, contexts, url, suffix, change_one, post, get, buy, advance, errors)
            verify_order_screens(contexts, url, x, price, buy, delivery_of, report, stock, change_one, get, post, errors)
            assert not errors, errors
        finally:
            browser.close()


def verify_order_screens(contexts, url, product, price, buy, delivery_of, report, stock, change_one, get, post, errors):
    """SCRUM-246: one discounted order on every screen that shows it, as it goes Processing → InTransit → Delivered →
    partial return → receipt confirmation → refund. Each screen is reloaded and must agree on the status, the items, the
    paid unit price, the units still returnable and the refund. The earlier steps check the same rules through the API."""
    assert money(get("buyer", f'/api/products/{product["id"]}').json()["price"]) == price, "The discount of step 1 ended."
    revenue_before = report()[0]
    stock_before = stock(product)
    order, _ = buy(product, 2)
    total = price * 2
    pages = {who: contexts[who].new_page() for who in ("buyer", "pm", "sales")}
    for page in pages.values():
        page.on("pageerror", lambda error: errors.append(str(error)))
    buyer, pm, sales = pages["buyer"], pages["pm"], pages["sales"]
    line = f'{product["name"]} · 2 × {lira(price)}'
    labels = {"Processing": "Processing", "InTransit": "In transit", "Delivered": "Delivered"}

    def customer_card():
        buyer.goto(url + "/orders")
        card = buyer.locator("li.order-card").filter(has=buyer.locator(f'a[href="/order-confirmation?orderId={order}"]'))
        expect(card).to_have_count(1)
        return card

    def customer_sees(status, returnable, notes=()):
        card = customer_card()
        expect(card.locator(".order-card-head")).to_contain_text(labels[status])
        expect(card.locator(".order-card-total")).to_have_text(f"2 items · {lira(total)}")
        cancel = card.get_by_role("button", name=re.compile("^Cancel order"))
        ask = card.get_by_role("button", name=re.compile("^Request a return"))
        expect(cancel).to_have_count(1 if status == "Processing" else 0)
        expect(ask).to_have_count(1 if status == "Delivered" and returnable else 0)
        for note in notes:
            expect(card.get_by_role("list", name="Returns")).to_contain_text(note)
        if not notes:
            expect(card.get_by_role("list", name="Returns")).to_have_count(0)
        if returnable:
            ask.click()
            dialog = buyer.locator("dialog[open]")
            expect(dialog.get_by_label("Product")).to_contain_text(f'{product["name"]} ({lira(price)} each)')
            expect(dialog.get_by_text(f"Up to {returnable}.", exact=True)).to_be_visible()
            buyer.keyboard.press("Escape")
            expect(buyer.locator("dialog[open]")).to_have_count(0)
        buyer.goto(f"{url}/order-confirmation?orderId={order}")
        expect(buyer.locator("#order-status")).to_contain_text(f"{status} · Payment:")
        expect(buyer.locator("#lines")).to_have_text(re.compile(re.escape(line)))
        expect(buyer.locator("#total")).to_have_text(lira(total))
        return card

    def manager_row(status):
        pm.goto(url + "/manage/deliveries")
        row = pm.locator("tr").filter(has=pm.get_by_text(f"Order #{order}", exact=True))
        more = pm.get_by_role("button", name="Load more deliveries")
        expect(pm.locator("tbody tr").first).to_be_visible()
        while row.count() == 0 and more.count() == 1:  # The list is oldest first, 50 a page.
            shown = pm.locator("tbody tr").count()
            more.click()
            expect(pm.locator("tbody tr")).not_to_have_count(shown)
        expect(row).to_have_count(1)
        expect(row).to_contain_text(f'#{product["id"]} {product["name"]} × 2')
        expect(row).to_contain_text(lira(total))
        expect(row).to_contain_text(labels[status])
        return row

    def pdf_from(page, press):
        with page.expect_download() as saved:
            press()
        return Path(saved.value.path()).read_bytes()

    customer_pdf = None
    for status, next_step in (("Processing", "Mark in transit"), ("InTransit", "Mark delivered"), ("Delivered", None)):
        customer_sees(status, 2 if status == "Delivered" else 0)
        row = manager_row(status)
        if next_step is None:
            expect(row.get_by_text("Complete", exact=True)).to_be_visible()
            break
        if status == "Processing":
            # The invoice buttons of the delivery open and download the order's own PDF and never move the delivery.
            version = delivery_of(order)["version"]
            with pm.context.expect_page() as opened:
                row.get_by_role("button", name=f"View invoice for order #{order} (opens in a new tab)").click()
            expect(pm.get_by_text(f"Invoice for order #{order} opened in a new tab.", exact=True)).to_be_attached()
            if not opened.value.is_closed():
                opened.value.close()
            downloaded = pdf_from(pm, row.get_by_role("button", name=f"Download invoice for order #{order} as PDF").click)
            customer_pdf = get("buyer", f"/api/customer/orders/{order}/invoice").body()
            assert downloaded == customer_pdf, "The delivery's invoice is not the customer's invoice."
            assert delivery_of(order)["status"] == "Processing" and delivery_of(order)["version"] == version, \
                "Opening the invoice changed the delivery."
        row.get_by_role("button", name=next_step).click()
        expect(pm.get_by_text(re.compile(r"^Delivery #\d+ updated\.$"))).to_be_visible()
    print("PASS: the customer's card and receipt and the product manager's row agree on status, items and paid price at "
          "Processing, InTransit and Delivered; cancel shows only while Processing, return only once delivered")

    # The customer asks for one of the two units back in the browser.
    card = customer_card()
    card.get_by_role("button", name=re.compile("^Request a return")).click()
    dialog = buyer.locator("dialog[open]")
    dialog.get_by_label("Quantity").fill("1")
    expect(dialog.get_by_text(f"Refund after approval: {lira(price)} (the price you paid).")).to_be_visible()
    dialog.get_by_role("button", name="Request return").click()
    expect(buyer.locator("dialog[open]")).to_have_count(0)
    customer_sees("Delivered", 1, [f'Return requested: {product["name"]} (waiting for approval)'])
    assert stock(product) == stock_before - 2, "A request alone must not restock."

    # The sales manager sees the same unit and refund, must confirm the receipt, then approves.
    sales.goto(url + "/manage/returns")
    row = sales.locator("tr").filter(has=sales.get_by_text(f"Order #{order}", exact=True))
    expect(row).to_have_count(1)
    expect(row).to_contain_text(f'1 × {product["name"]}')
    expect(row).to_contain_text(lira(price))
    row.get_by_role("button", name=re.compile(r"^Approve return #")).click()
    dialog = sales.locator("dialog[open]")
    confirm = dialog.get_by_role("button", name="Approve and refund")
    expect(confirm).to_be_disabled()
    dialog.get_by_label("I confirm the returned product has been physically received.").check()
    confirm.click()
    expect(sales.get_by_text(re.compile(rf"approved: 1 back in stock, {re.escape(lira(price))} refunded"))).to_be_visible()

    # After a reload every screen tells the same story: one unit refunded at the paid price, one still returnable.
    customer_sees("Delivered", 1, [f'Refunded: {product["name"]}'])
    manager_row("Delivered")
    sales.goto(url + "/manage/returns")
    sales.get_by_role("button", name="All", exact=True).click()
    row = sales.locator("tr").filter(has=sales.get_by_text(f"Order #{order}", exact=True))
    expect(row).to_contain_text("Refunded")
    expect(row).to_contain_text(lira(price))
    assert stock(product) == stock_before - 1, "The approval must restore exactly the returned unit."
    assert report()[0] - revenue_before == total - price, "The report must count two paid units minus the one refund."

    # The sales manager's invoice list shows the order once, at the full paid total, and gives the same PDF.
    sales.goto(url + "/manage/invoices")
    invoice = sales.locator(".admin-invoice").filter(has_text=re.compile(rf"Order #{order} ·"))
    expect(invoice).to_have_count(1)
    expect(invoice.locator(".admin-invoice-total")).to_have_text(lira(total))
    number = invoice.locator(".admin-invoice-no").inner_text()
    listed = pdf_from(sales, invoice.get_by_role("button", name=f"Download invoice {number} as PDF", exact=True).click)
    assert listed == customer_pdf, "The sales manager's invoice is not the customer's invoice."
    assert number in pdf_text(listed) and lira(price) in pdf_text(listed), "The PDF lacks its number or the paid price."
    assert delivery_of(order)["status"] == "Delivered", "Opening the invoice changed the delivery."
    print("PASS: return request, receipt confirmation and refund agree on the customer's card, the returns queue, the "
          "invoice list, the PDF, stock and the report after reload; invoices never move the delivery")

    # Past the 30 days the last unit can no longer be asked for, on screen or through the API.
    change_one(f"UPDATE Orders SET PurchasedAt = UTC_TIMESTAMP(6) - INTERVAL 31 DAY WHERE Id = {int(order)}")
    customer_sees("Delivered", 0, [f'Refunded: {product["name"]}'])
    late = post("buyer", f"/api/customer/orders/{order}/returns", {"productId": product["id"], "quantity": 1})
    assert late.status in (400, 409), late.status
    for page in pages.values():
        page.close()
    print("PASS: 31 days after the purchase the return button is gone and the API refuses the request")


def verify_overview(browser, contexts, url, suffix, change_one, post, get, buy, advance, errors):
    """SCRUM-249: any two dates, with numbers worked out by hand and compared with the API and everything on screen."""
    def watch(page):
        page.on("pageerror", lambda error: errors.append(str(error)))
        return page

    # 7. The product manager adds two products on the Catalog screen: one costs 640.50, the other has no cost.
    catalog = watch(contexts["pm"].new_page())
    sent = []
    catalog.on("request", lambda request: sent.append(request.post_data_json)
               if request.method == "POST" and request.url.endswith("/api/product-management/products") else None)
    catalog.goto(url + "/manage/catalog")
    form = catalog.locator("#catalog-product-form")
    category = form.get_by_label("Category", exact=True)
    option = category.locator("option", has_text="Smartphones")
    expect(option).to_have_count(1)
    cost = form.get_by_label("Cost (TRY, optional)", exact=True)
    add = form.get_by_role("button", name="Add product", exact=True)
    products = {}
    for name, price, own_cost in [("costed", "1000.00", "640.50"), ("default", "499.90", "")]:
        title = f"Profit {name} {suffix}"
        category.select_option(label=option.inner_text())
        for label, value in {"Name": title, "Model": "PR-1", "SKU": f"{name}-{suffix}", "Serial number": f"SN-{name}-{suffix}",
                             "Description": "A product of the profit check.", "Price (TRY)": price, "Stock quantity": "20", "Warranty": "2 years",
                             "Distributor": f"Profit Distribution {suffix}", "Distributor contact": "profit@example.com"}.items():
            form.get_by_label(label, exact=True).fill(value)
        if own_cost:
            for bad in ("-1", "10000000", "1.234"):
                cost.fill(bad)
                add.click()
                expect(cost).to_have_attribute("aria-invalid", "true")
            assert not sent, "an invalid cost was sent"
        cost.fill(own_cost)
        add.click()
        expect(catalog.get_by_role("status").filter(has_text=f"Product created: {title}.")).to_have_count(1)
        products[name] = next(p for p in get("buyer", "/api/products").json() if p["name"] == title)
    assert sent[0]["cost"] == 640.5 and "cost" not in sent[1], sent
    catalog.get_by_placeholder("Search name, model or SKU").fill(f"costed-{suffix}")
    catalog.get_by_role("button", name=f"Edit product Profit costed {suffix}", exact=True).click()
    expect(form.get_by_label("Name", exact=True)).to_have_value(f"Profit costed {suffix}")
    expect(cost).to_have_count(0)
    catalog.close()
    a, b = products["costed"], products["default"]
    print("PASS: the product manager's screen refuses a bad cost, stores a given one, allows none, and does not edit it")

    # 8. Six orders; two of them at 20% off. The discount is over before anything is refunded.
    now = datetime.now(timezone.utc)
    discount = post("sales", "/api/sales/discounts", {
        "name": f"Profit check {suffix}", "rate": 0.2, "startsAt": (now - timedelta(minutes=2)).isoformat(),
        "endsAt": (now + timedelta(days=1)).isoformat(), "productIds": [a["id"], b["id"]]})
    assert discount.status == 201, discount.text()
    orders = {"discounted": buy(a, 3)[0], "discounted default": buy(b, 2)[0]}
    assert post("sales", f'/api/sales/discounts/{discount.json()["id"]}/cancel').status == 200
    assert money(get("buyer", f'/api/products/{a["id"]}').json()["price"]) == Decimal("1000.00"), "The discount still runs."
    orders.update({"full default": buy(b, 1)[0], "cancelled": buy(a, 1)[0], "day before": buy(b, 1)[0], "day after": buy(b, 1)[0]})
    assert post("buyer", f'/api/customer/orders/{orders["cancelled"]}/cancel').status == 200
    advance(orders["discounted"], "InTransit")
    advance(orders["discounted"], "Delivered")
    asked = post("buyer", f'/api/customer/orders/{orders["discounted"]}/returns', {"productId": a["id"], "quantity": 1, "reason": "Check"})
    assert asked.status == 201 and money(asked.json()["refundAmount"]) == Decimal("800.00"), asked.text()
    assert post("sales", f'/api/sales/returns/{asked.json()["id"]}/approve').status == 200

    # No customer answer or page has the cost, after everything a customer can do with the product.
    assert post("buyer", "/api/cart/items", {"productId": a["id"], "quantity": 1}).status == 200
    assert post("buyer", f'/api/customer/wishlist/{a["id"]}').status == 204
    for path in ("/api/products", f'/api/products/{a["id"]}', "/api/catalog", "/api/cart", "/api/customer/checkout", "/api/customer/wishlist",
                 "/api/customer/orders", "/api/customer/dashboard", f'/api/customer/orders/{orders["discounted"]}/invoice/details'):
        answer = get("buyer", path)
        assert answer.status == 200, (path, answer.status)
        leaked = [key for key in keys_of(answer.json()) if "cost" in key.lower()]
        assert not leaked and "640.5" not in answer.text(), (path, leaked)
    shop = watch(contexts["buyer"].new_page())
    for path in (f'/product?id={a["id"]}', "/cart", "/checkout", "/orders", "/wishlist"):
        shop.goto(url + path)
        expect(shop.get_by_text(a["name"], exact=False).first).to_be_visible()
        assert "640,50" not in shop.content() and "640.5" not in shop.content(), path
    shop.close()
    print("PASS: no customer-facing answer or page carries the cost")

    # The events go to four UTC days of an old year, to the first and the last microsecond, with one sale just outside each end.
    first = datetime(random.randint(2012, 2015), 1, 10, tzinfo=timezone.utc) + timedelta(days=random.randint(0, 330))
    day, tick = timedelta(days=1), timedelta(microseconds=1)
    iso = lambda moment: moment.strftime("%Y-%m-%d")
    days = [iso(first + day * index) for index in range(4)]
    sales = contexts["sales"]
    query = lambda start, end: f"from={start}T00:00:00.000Z&to={end}T00:00:00.000Z"
    empty = get("sales", f"/api/sales/reports/profit?{query(iso(first - day * 9), iso(first + day * 9))}").json()
    assert (empty["revenue"], empty["cost"], len(empty["days"])) == (0, 0, 18), "The chosen old days are not empty; run the check again."
    sql = lambda moment: moment.strftime("%Y-%m-%d %H:%M:%S.%f")
    for name, moment in [("day before", first - tick), ("discounted", first), ("discounted default", first + day - tick),
                         ("full default", first + day), ("cancelled", first + day + timedelta(hours=12)), ("day after", first + day * 4)]:
        change_one(f"UPDATE Payments SET ConfirmedAt = '{sql(moment)}' WHERE OrderId = {int(orders[name])}")
    for name, moment in [("cancelled", first + day * 2 + timedelta(hours=1)), ("discounted", first + day * 4 - tick)]:
        change_one(f"UPDATE Refunds SET CompletedAt = '{sql(moment)}' WHERE OrderId = {int(orders[name])}")

    # Worked out by hand, not with the code under test: (revenue, cost, profit).
    expected = [
        ("3199.84", "2321.42", "878.42"),    # 3 x 800.00 and 2 x 399.92 paid; cost 3 x 640.50 and 2 x 199.96 (half of the price paid)
        ("1499.90", "890.45", "609.45"),     # 499.90 and 1000.00 paid; cost 249.95 and 640.50
        ("-1000.00", "-640.50", "-359.50"),  # the 1000.00 order is cancelled
        ("-800.00", "-640.50", "-159.50")]   # one of the three comes back after the discount: 800.00 was paid, not 1000.00
    expected = [tuple(map(Decimal, row)) for row in expected]
    total = tuple(map(Decimal, ("2899.74", "1930.87", "968.87")))
    gross, refunds = Decimal("4699.74"), Decimal("1800.00")
    data = get("sales", f"/api/sales/reports/profit?{query(days[0], iso(first + day * 4))}").json()
    amounts = lambda row: tuple(money(row[key]) for key in ("revenue", "cost", "profit"))
    assert [row["date"] for row in data["days"]] == days and [amounts(row) for row in data["days"]] == expected, data
    assert amounts(data) == total, data
    print("PASS: the API's four days equal the numbers worked out by hand: discount, 50% default, own cost, cancellation, late refund")

    # 9. The screen shows the same range and numbers everywhere, also for a browser ten hours behind UTC.
    page = watch(browser.new_context(storage_state=sales.storage_state(), timezone_id="Pacific/Honolulu", reduced_motion="reduce",
                                     viewport={"width": 1280, "height": 900}).new_page())
    requests = []
    page.on("request", lambda request: requests.append(request.url)
            if re.search(r"/api/sales/(dashboard|reports/profit)\?", request.url) else None)
    cards = page.locator(".admin-kpi-value .admin-sr")
    written = lambda value: re.compile("^" + re.escape(lira(value) if value >= 0 else "-" + lira(-value)).replace(" ", r"\s") + "$")
    human = lambda value: datetime.strptime(value, "%Y-%m-%d").strftime("%d.%m.%Y")

    def shows(start, end, gross_, refunds_, sums, rows):
        count = (datetime.strptime(end, "%Y-%m-%d") - datetime.strptime(start, "%Y-%m-%d")).days + 1
        label = f"{count} day{'' if count == 1 else 's'}, {human(start)}{'' if count == 1 else ' to ' + human(end)} (UTC)."
        expect(page.locator(".admin-overview-head .admin-lead")).to_have_text(label)
        expect(page.locator(".admin-chart-lead")).to_contain_text(label)
        expect(cards).to_have_text([written(value) for value in (gross_, refunds_, sums[0], sums[2])])
        expect(page.locator(".admin-chart-legend b")).to_have_text([written(value) for value in sums])
        table = page.locator(".admin-chart-table")
        if not table.evaluate("element => element.open"):
            table.locator("summary").click()
        expect(table.locator("tbody tr")).to_have_count(len(rows))
        for index, row in enumerate(rows):
            expect(table.locator("tbody tr").nth(index).locator("td")).to_have_text([written(value) for value in row])

    def address(start, end):
        return f"{url}/manage?from={start}&to={end}"

    page.goto(address(days[0], days[3]))
    shows(days[0], days[3], gross, refunds, total, expected)
    assert any(query(days[0], iso(first + day * 4)) in request.replace("%3A", ":") for request in requests), requests
    # The four days before hold one sale of 499.90: net revenue went up by 2399.84 / 499.90 = 480%.
    expect(page.locator(".admin-kpi-change").nth(2)).to_contain_text("up 480% on the previous 4 days")
    chart = page.locator(".admin-chart-plot svg")
    chart.focus()
    for value, row in zip(days, expected):
        page.keyboard.press("ArrowRight")
        spoken = f"{human(value)}: revenue {{}}, cost {{}}, profit {{}}"
        texts = [re.sub(r"^\^|\$$", "", written(amount).pattern) for amount in row]
        expect(page.locator(".admin-chart-plot [role=status]")).to_have_text(re.compile("^" + spoken.format(*texts) + "$"))
        expect(page.locator(".admin-chart-tip b")).to_have_text([written(amount) for amount in row])
    page.reload()
    shows(days[0], days[3], gross, refunds, total, expected)
    page.goto(address(days[3], days[3]))
    shows(days[3], days[3], Decimal(0), Decimal("800.00"), expected[3], expected[3:])
    expect(page.locator(".admin-chart-sparse")).to_contain_text("A trend needs at least 3 days.")
    nothing = (Decimal(0),) * 3
    page.goto(address(iso(first + day * 5), iso(first + day * 8)))
    shows(iso(first + day * 5), iso(first + day * 8), Decimal(0), Decimal(0), nothing, [nothing] * 4)
    expect(page.locator(".admin-chart-note")).to_have_text("No sales in this period.")
    print("PASS: cards, legend, tooltip, table and API agree for four days, one day and an empty range; days are UTC")

    # 10. Bad dates in the address ask for nothing; a failed request never leaves the old numbers under new dates.
    for bad, message, invalid in [
            (f"from={days[1]}&to={days[0]}", "on or after the start date", ("From", "To")), (f"from={days[0]}", "Choose a start and an end date", ("To",)),
            ("from=2025-02-30&to=2025-03-01", "Choose a start and an end date", ("From",)), ("from=2025-01-01&to=2026-01-02", "at most 366 days", ("From", "To"))]:
        requests.clear()
        page.goto(f"{url}/manage?{bad}")
        expect(page.get_by_role("alert")).to_contain_text(message)
        for label in ("From", "To"):
            expect(page.get_by_label(label, exact=True)).to_have_attribute("aria-invalid", "true") if label in invalid \
                else expect(page.get_by_label(label, exact=True)).not_to_have_attribute("aria-invalid", "true")
        expect(page.locator(".admin-kpi, .admin-chart")).to_have_count(0)
        assert not requests, (bad, requests)
    page.goto(address("2025-01-01", "2026-01-01"))
    expect(page.locator(".admin-overview-head .admin-lead")).to_have_text("366 days, 01.01.2025 to 01.01.2026 (UTC).")
    expect(page.locator(".admin-chart-legend")).to_be_visible()
    expect(page.get_by_role("alert")).to_have_count(0)

    page.goto(address(days[0], days[3]))
    shows(days[0], days[3], gross, refunds, total, expected)
    down = re.compile(r"/api/sales/(dashboard|reports/profit)\?")
    page.route(down, lambda route: route.fulfill(status=503, body="{}"))
    page.get_by_label("To", exact=True).fill(days[1])
    page.get_by_role("button", name="Show", exact=True).click()
    expect(page.get_by_role("alert").first).to_be_visible()
    expect(cards).to_have_text(["—"] * 4)
    expect(page.locator(".admin-chart-legend, .admin-chart-table")).to_have_count(0)
    page.unroute(down)
    print("PASS: bad dates explain themselves and request nothing; 366 days work; a failure shows no old numbers")

    # 11. Keyboard only, on a phone and a desktop: correct reversed dates, then go back to a chip.
    first_two = tuple(sum(column) for column in zip(*expected[:2]))
    for width in (375, 1280):
        page.set_viewport_size({"width": width, "height": 800})
        page.goto(address(days[0], days[3]))
        page.get_by_label("To", exact=True).fill(iso(first - day))
        page.get_by_label("From", exact=True).focus()
        show = page.get_by_role("button", name="Show", exact=True)

        def tab_to_show():
            for _ in range(12):  # A date field has several stops of its own (day, month, year, calendar).
                page.keyboard.press("Tab")
                if show.evaluate("element => element === document.activeElement"):
                    return
            raise AssertionError("Show was not reached with Tab.")
        tab_to_show()
        page.keyboard.press("Enter")
        expect(page.get_by_role("alert")).to_contain_text("on or after the start date")
        expect(page.get_by_label("From", exact=True)).to_be_focused()
        page.get_by_label("To", exact=True).fill(days[1])
        tab_to_show()
        page.keyboard.press("Enter")
        expect(page).to_have_url(address(days[0], days[1]))
        shows(days[0], days[1], gross, Decimal(0), first_two, expected[:2])
        expect(show).to_be_focused()
        outline, height = show.evaluate("e => [getComputedStyle(e).outlineStyle, e.getBoundingClientRect().height]")
        assert outline != "none" and height >= 44, (width, outline, height)
        assert page.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth"), f"sideways scroll at {width}px"
        chip = page.get_by_role("button", name="7 days", exact=True)
        chip.focus()
        page.keyboard.press("Enter")
        expect(page).to_have_url(url + "/manage?days=7")
        expect(chip).to_have_attribute("aria-pressed", "true")
        expect(page.get_by_label("To", exact=True)).to_have_value(iso(datetime.now(timezone.utc)))
    page.context.close()
    print("PASS: at 375 and 1280px the keyboard corrects the dates, applies them and returns to a chip")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:5200")
    parser.add_argument("--operator-assembly", required=True)
    parser.add_argument("--browser-executable")
    parser.add_argument("--smtp-api-url", required=True, help="disposable Mailpit API")
    parser.add_argument("--mysql-container", required=True, help="the throwaway MySQL container of the server under test")
    parser.add_argument("--database", default="onlinestore")
    args = parser.parse_args()
    verify(args.url, args.operator_assembly, open_database(args.mysql_container, args.database), args.browser_executable, args.smtp_api_url)


if __name__ == "__main__":
    main()
