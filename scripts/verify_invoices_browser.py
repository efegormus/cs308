#!/usr/bin/env python3
"""Check the sales manager's invoice list by date range against the real API, database and PDF files (SCRUM-260).

Nothing is mocked. The check registers its own accounts, buys real stock and then moves its OWN invoices to an old
two-day range with SQL, because an invoice cannot be issued one microsecond before midnight on demand. It also damages
and repairs one of its own PDF files. Use a disposable database only: accounts, orders and a discount stay behind.
"""
import argparse
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import hashlib
import io
import os
from pathlib import Path
import random
import re
import secrets
import subprocess
import time
from urllib.parse import parse_qs, urlparse
import uuid

from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader

LIST = re.compile(r"/api/sales/invoices\?")
ISTANBUL = timezone(timedelta(hours=3))  # No clock changes since 2016; the browser gets the same zone by name.


def lira(value):
    """1999.9 → "₺1.999,90", as the site and the PDF print it."""
    return "₺" + f"{Decimal(str(value)):,.2f}".translate(str.maketrans(",.", ".,"))


def pdf_text(content):
    return " ".join(PdfReader(io.BytesIO(content)).pages[0].extract_text().split())


def open_database(container, database):
    """Runs SQL in the disposable MySQL container; the password comes from MYSQL_APP_PASSWORD, never an argument."""
    if container.startswith("cs308-mysql"):
        raise ValueError("That is the development database of compose.yaml. Use a throwaway MySQL container.")
    if not re.fullmatch(r"[a-z0-9_]+", database):
        raise ValueError("Invalid database name.")
    environment = {**os.environ, "MYSQL_PWD": os.environ["MYSQL_APP_PASSWORD"]}

    def change_one(statement):
        result = subprocess.run(["docker", "exec", "--env", "MYSQL_PWD", container, "mysql", "--host=127.0.0.1", "--user=onlinestore",
                                 "--skip-column-names", f"--database={database}", f"--execute={statement}; SELECT ROW_COUNT();"],
                                env=environment, capture_output=True, text=True)
        assert result.returncode == 0, f"SQL failed: {result.stderr}"
        assert result.stdout.strip() == "1", "The container does not hold the database of the server under test."
    return change_one


def verify(url, assembly, storage, change_one, executable=None):
    if urlparse(url).hostname not in ("localhost", "127.0.0.1"):
        raise ValueError("Invoice verification is restricted to a disposable local server.")
    url = url.rstrip("/")
    assembly, storage = Path(assembly).resolve(), Path(storage).resolve()
    if not assembly.is_file():
        raise ValueError("Supply the built or published OnlineStore.dll for the trusted role-assignment fixture.")
    if not storage.is_dir():
        raise ValueError("Supply the folder where the server keeps invoice PDFs.")
    suffix = uuid.uuid4().hex[:10]
    password = secrets.token_urlsafe(24)
    emails = {who: f"invoices-{who}-{suffix}@example.com" for who in ("buyer", "sales", "pm")}

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, **({"executable_path": executable} if executable else {"channel": "chromium"}))
        contexts = {who: browser.new_context(viewport={"width": 1280, "height": 900}, timezone_id="Europe/Istanbul",
                                             accept_downloads=True) for who in emails}

        def post(who, path, body=None):
            # Register and login share 10 attempts a minute per address with every other check. This one needs 6; when
            # the window is used up it waits as long as the server says, once.
            request = contexts[who].request
            for attempt in range(2):
                token = request.get(url + "/api/auth/csrf").json()["token"]
                response = request.post(url + path, data=body if body is not None else {}, headers={"X-CSRF-TOKEN": token})
                if response.status != 429 or attempt:
                    return response
                wait = int(response.headers.get("retry-after", "60")) + 1
                print(f"INFO: {path} answered 429 (shared login/register limit); waiting {wait} s once")
                time.sleep(wait)

        def get(who, path):
            return contexts[who].request.get(url + path)

        def buy(product, quantity):
            assert post("buyer", "/api/cart/items", {"productId": product["id"], "quantity": quantity}).status == 200
            quote = get("buyer", "/api/customer/checkout").json()
            response = post("buyer", "/api/customer/checkout", {
                "cartId": quote["cartId"], "idempotencyKey": str(uuid.uuid4()), "quoteToken": quote["quoteToken"],
                "payment": {"number": "4242424242424242", "expiryMonth": 12, "expiryYear": datetime.now().year + 1, "securityCode": "123"}})
            assert response.status == 201 and response.json()["invoiceStatus"] == "Ready", response.text()
            order = response.json()["orderId"]
            return {"order": order, "number": get("buyer", f"/api/customer/orders/{order}/invoice/details").json()["invoiceNumber"],
                    "total": Decimal(str(response.json()["total"]))}

        try:
            for who in emails:
                response = post(who, "/api/auth/register", {"name": f"Invoice {who}", "email": emails[who], "taxId": "10000000146",
                                                            "homeAddress": "Invoice check address", "password": password})
                assert response.status == 201, f"Fixture registration failed for {who}: {response.status}"
            for who, role in (("sales", "SalesManager"), ("pm", "ProductManager")):
                subprocess.run(["dotnet", str(assembly), "--set-role", emails[who], role], cwd=assembly.parent,
                               env=os.environ.copy(), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
            for who in emails:
                assert post(who, "/api/auth/login", {"email": emails[who], "password": password}).status == 200, f"Login failed for {who}."

            # Four invoices around the edges of two local days in an old year that has no other invoices.
            product = next(p for p in get("buyer", "/api/products").json() if p["stockQuantity"] >= 6 and p["price"] > 0
                           and p.get("listPrice", p["price"]) == p["price"])
            first = datetime(random.randint(2017, 2020), 1, 5, tzinfo=ISTANBUL) + timedelta(days=random.randint(0, 340))
            end, tick = first + timedelta(days=2), timedelta(microseconds=1)
            invoices = {name: {**buy(product, quantity), "at": at} for name, quantity, at in [
                ("before", 1, first - tick), ("start", 1, first), ("last", 2, end - tick), ("after", 1, end)]}
            for invoice in invoices.values():
                moment = invoice["at"].astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S.%f")
                change_one(f"UPDATE Invoices SET IssuedAt = '{moment}' WHERE OrderId = {int(invoice['order'])}")
            days = (first.strftime("%Y-%m-%d"), (end - tick).strftime("%Y-%m-%d"))
            address = f"{url}/manage/invoices?from={days[0]}&to={days[1]}"
            paid = invoices["last"]
            unit = Decimal(str(product["price"]))
            assert paid["total"] == unit * 2

            page = contexts["sales"].new_page()
            errors, asked = [], []

            def watch(target):
                target.on("pageerror", lambda error: errors.append(str(error)))
                target.on("request", lambda request: asked.append(parse_qs(urlparse(request.url).query)) if LIST.search(request.url) else None)

            def shows(target, *names):
                expect(target.locator(".admin-invoice-no")).to_have_text([invoices[name]["number"] for name in names])
                total = sum((invoices[name]["total"] for name in names), Decimal(0))
                expect(target.locator("#invoices-summary")).to_have_text(
                    f"{len(names)} invoice{'' if len(names) == 1 else 's'} · {lira(total)}")

            # 1. Both days are included, and only them, as the manager's local days.
            watch(page)
            page.goto(address)
            shows(page, "last", "start")
            utc = lambda moment: moment.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
            assert asked[-1]["from"] == [utc(first)] and asked[-1]["to"] == [utc(end)], asked[-1]
            page.goto(f"{url}/manage/invoices?from={days[1]}&to={days[1]}")
            shows(page, "last")
            # The same two days for a manager in New York begin and end hours later: another set of invoices.
            abroad = browser.new_context(storage_state=contexts["sales"].storage_state(), timezone_id="America/New_York").new_page()
            watch(abroad)
            abroad.goto(address)
            shows(abroad, "after", "last")
            abroad.context.close()
            print("PASS: the list has exactly the invoices of the manager's two local days, to the microsecond, in two time zones")

            # 2. Dates from the address that are not valid are explained; nothing is requested or listed.
            for query, message, invalid in [
                    (f"from={days[1]}&to={days[0]}", "on or after the start date", ["From", "To"]),
                    ("from=2020-02-30&to=2020-03-01", "Choose a start and an end date", ["From"]),
                    ("from=2020-01-01&to=abc", "Choose a start and an end date", ["To"]),
                    ("from=2017-01-01&to=2020-01-01", "at most 366 days", ["From", "To"])]:
                asked.clear()
                page.goto(f"{url}/manage/invoices?{query}")
                expect(page.get_by_role("alert")).to_contain_text(message)
                for label in ("From", "To"):
                    field = page.get_by_label(label, exact=True)
                    if label in invalid:
                        expect(field).to_have_attribute("aria-invalid", "true")
                        expect(field).to_have_attribute("aria-describedby", "invoices-error")
                    else:
                        expect(field).not_to_have_attribute("aria-invalid", "true")
                expect(page.locator(".admin-invoice, #invoices-summary")).to_have_count(0)
                assert not asked, f"{query} sent a request"
            print("PASS: reversed, impossible, malformed and too distant dates in the address show the reason and send nothing")

            # 3. Keyboard only, on a phone and on a desktop: correct the dates, then open and download the first invoice.
            row = page.locator(".admin-invoice").filter(has_text=paid["number"])
            problem = row.get_by_role("alert")
            open_button = row.get_by_role("button", name=f"Open invoice {paid['number']} (opens in a new tab)", exact=True)
            pdf_button = row.get_by_role("button", name=f"Download invoice {paid['number']} as PDF", exact=True)

            def open_pdf(press):
                """The tab gets the PDF. Headless Chromium without a PDF viewer turns that into a download."""
                arrived = []
                listen = lambda tab: tab.on("download", lambda download: arrived.append(download))
                page.context.on("page", listen)
                with page.context.expect_page() as opened:
                    press()
                expect(page.get_by_text(f"Invoice {paid['number']} opened in a new tab.", exact=True)).to_be_attached()
                tab = opened.value
                for _ in range(50):
                    if arrived or tab.url.startswith("blob:"):
                        break
                    page.wait_for_timeout(100)
                assert arrived or tab.url.startswith("blob:"), tab.url
                page.context.remove_listener("page", listen)
                if not tab.is_closed():
                    tab.close()

            def download_pdf(press):
                with page.expect_download() as saved:
                    press()
                assert saved.value.suggested_filename == f"{paid['number']}.pdf"
                return Path(saved.value.path()).read_bytes()

            for width in (375, 1280):
                page.set_viewport_size({"width": width, "height": 800})
                page.goto(f"{url}/manage/invoices?from={days[1]}&to={days[0]}")
                expect(page.get_by_role("alert")).to_be_visible()
                page.get_by_label("From", exact=True).fill(days[0])
                page.get_by_label("To", exact=True).fill(days[1])
                page.get_by_label("From", exact=True).focus()
                for _ in range(12):  # A date field has several stops of its own (day, month, year, calendar).
                    page.keyboard.press("Tab")
                    if page.evaluate("() => document.activeElement.type") == "submit":
                        break
                expect(page.get_by_role("button", name="Show", exact=True)).to_be_focused()
                page.keyboard.press("Enter")
                shows(page, "last", "start")
                expect(page.get_by_role("button", name="Show", exact=True)).to_be_focused()
                for name in ("Open", "Print", "Download"):
                    page.keyboard.press("Tab")
                    button = row.get_by_role("button", name=re.compile(f"^{name} invoice {paid['number']}"))
                    expect(button).to_be_focused()
                    # offsetHeight is the layout height in whole pixels. getBoundingClientRect().height can come out a hair
                    # under 44 (43.99997 was seen in CI) on a button that is 44px high, which failed this check at random.
                    outline, height = button.evaluate("e => [getComputedStyle(e).outlineStyle, e.offsetHeight]")
                    assert outline != "none" and height >= 44, (width, name, outline, height)
                    if name == "Open":
                        open_pdf(lambda: page.keyboard.press("Enter"))
                        page.bring_to_front()
                        expect(button).to_be_focused()
                original = download_pdf(lambda: page.keyboard.press("Space"))
                expect(pdf_button).to_be_focused()
                assert page.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth"), f"sideways scroll at {width}px"
            printed = f"2 {lira(unit)} {lira(unit * 2)} Total: {lira(unit * 2)}"
            assert printed in pdf_text(original) and paid["number"] in pdf_text(original), pdf_text(original)
            print("PASS: at 375 and 1280px the keyboard corrects the dates and opens and downloads the invoice; focus is kept")

            # 4. A later discount and a refund never reach the PDF, not even when the file is lost and made again.
            now = datetime.now(timezone.utc)
            response = post("sales", "/api/sales/discounts", {"name": f"Invoice check {suffix}", "rate": 0.5, "productIds": [product["id"]],
                "startsAt": (now - timedelta(minutes=2)).isoformat(), "endsAt": (now + timedelta(days=1)).isoformat()})
            assert response.status == 201, response.text()
            assert Decimal(str(get("buyer", f"/api/products/{product['id']}").json()["price"])) < unit, "The later discount is not active."
            for status in ("InTransit", "Delivered"):
                after, delivery = 0, None
                while delivery is None:
                    answer = get("pm", f"/api/product-management/deliveries?afterId={after}").json()
                    delivery, after = next((d for d in answer["items"] if d["orderId"] == paid["order"]), None), answer["nextAfterId"]
                    assert delivery or after, "The delivery of the order was not listed."
                response = post("pm", f"/api/product-management/deliveries/{delivery['id']}/status", {"status": status, "version": delivery["version"]})
                assert response.status == 200, response.text()
            response = post("buyer", f"/api/customer/orders/{paid['order']}/returns", {"productId": product["id"], "quantity": 1, "reason": "Check"})
            assert response.status == 201, response.text()
            response = post("sales", f"/api/sales/returns/{response.json()['id']}/approve")
            assert response.status == 200 and Decimal(str(response.json()["refunded"])) == unit, response.text()
            page.reload()
            shows(page, "last", "start")
            assert hashlib.sha256(download_pdf(pdf_button.click)).digest() == hashlib.sha256(original).digest(), "The issued PDF changed."
            [file] = storage.glob(f"{paid['number']}-*.pdf")
            file.unlink()
            rebuilt = download_pdf(pdf_button.click)
            # Only the issue date differs: this check moved it with SQL after the first PDF was made.
            without_issue_date = lambda content: re.sub(r"Issued: \S+ \S+ ", "", pdf_text(content))
            assert file.is_file() and without_issue_date(rebuilt) == without_issue_date(original), pdf_text(rebuilt)
            assert printed in pdf_text(rebuilt)
            print("PASS: after a 50% discount and a refund the PDF, stored or rebuilt, still shows the paid price and total")

            # Print: the real PDF loads in one hidden frame under the server's own security policy. A headless browser has
            # no print dialog, so only window.print is replaced, by a counter; the dialog itself was checked by hand.
            printing = contexts["sales"].new_page()
            printing.add_init_script("""
                window.print = () => top.postMessage("printed", "*");
                if (top === window) {
                  window.prints = 0; window.kept = new Set();
                  addEventListener("message", event => { if (event.data === "printed") prints += 1; });
                  const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
                  URL.createObjectURL = blob => { const url = create(blob); kept.add(url); return url; };
                  URL.revokeObjectURL = url => { kept.delete(url); revoke(url); };
                }""")
            watch(printing)
            fetched = []
            printing.on("request", lambda request: fetched.append(request.url) if request.url.endswith("?inline=true") else None)
            printing.goto(address)
            shows(printing, "last", "start")
            for count, name in enumerate(("last", "start"), 1):
                printing.get_by_role("button", name=f"Print invoice {invoices[name]['number']}", exact=True).dblclick()
                printing.wait_for_function("count => prints === count", arg=count)
                expect(printing.locator("iframe")).to_have_count(1)
                assert len(fetched) == count and printing.evaluate("() => kept.size") == 1, "frames or blob addresses pile up"
            expect(printing.get_by_role("alert")).to_have_count(0)
            printing.close()
            print("PASS: Print loads the real PDF in one frame; a double click prints once and the old blob address is revoked")

            # 5. Failures are explained on the row and no broken tab stays open.
            def fails(message):
                for button in (open_button, pdf_button):
                    button.click()
                    expect(problem).to_contain_text(message)
                    expect(open_button).not_to_have_attribute("aria-disabled", "true")
                    assert len(page.context.pages) == 1, "a tab without a PDF stayed open"
                    page.reload()
                    shows(page, "last", "start")

            start = invoices["start"]
            file.unlink()
            file.mkdir()  # The server can neither read nor write this PDF now.
            try:
                fails("The request could not be completed")
            finally:
                file.rmdir()
            open_pdf(open_button.click)
            expect(problem).to_have_count(0)
            row = page.locator(".admin-invoice").filter(has_text=start["number"])
            problem = row.get_by_role("alert")
            open_button = row.get_by_role("button", name=f"Open invoice {start['number']} (opens in a new tab)", exact=True)
            pdf_button = row.get_by_role("button", name=f"Download invoice {start['number']} as PDF", exact=True)
            change_one(f"UPDATE Orders SET PaymentStatus = 'Pending' WHERE Id = {int(start['order'])}")  # No invoice PDF: 404.
            try:
                fails(f"The PDF of invoice {start['number']} was not found")
            finally:
                change_one(f"UPDATE Orders SET PaymentStatus = 'Confirmed' WHERE Id = {int(start['order'])}")
            print("PASS: a PDF the server cannot produce (500) or find (404) is explained on its row and no broken tab stays")

            # 6. An ended session leads to the login page, which knows the way back to the same dates.
            cookies = contexts["sales"].cookies()
            for button in (open_button, pdf_button):
                page.goto(address)
                shows(page, "last", "start")
                contexts["sales"].clear_cookies()
                button.click()
                page.wait_for_url(re.compile(r"/login"))
                assert days[0] in page.url and days[1] in page.url, page.url
                assert len(page.context.pages) == 1, "a tab without a PDF stayed open"
                contexts["sales"].add_cookies(cookies)
            print("PASS: Open and PDF with an ended session go to the login page and keep the chosen dates")
            assert not errors, errors
        finally:
            browser.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:5200")
    parser.add_argument("--operator-assembly", required=True)
    parser.add_argument("--invoice-storage", required=True, help="the folder where the server under test keeps its PDFs")
    parser.add_argument("--mysql-container", required=True, help="the throwaway MySQL container of the server under test")
    parser.add_argument("--database", default="onlinestore")
    parser.add_argument("--browser-executable")
    parser.add_argument("--disposable-database", action="store_true", required=True,
                        help="confirm that the server uses a throwaway database: accounts, orders and a discount stay in it")
    args = parser.parse_args()
    verify(args.url, args.operator_assembly, args.invoice_storage, open_database(args.mysql_container, args.database), args.browser_executable)


if __name__ == "__main__":
    main()
