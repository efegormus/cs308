#!/usr/bin/env python3
"""Check the admin panel (SCRUM-124) at /manage in a real browser against a disposable local server.

It registers a customer, a product manager and a sales manager, gives the managers their roles with the trusted
operator command (no HTTP route sets roles), then checks each role's menu, the sections, the skeleton while loading,
the review moderation flow (approve, reject, 409, empty queue), who may call the moderation API,
reduced motion, the mobile menu and that no page scrolls sideways.
"""
import argparse
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import time
from urllib.parse import parse_qs, urlparse
import uuid

from playwright.sync_api import Error as PlaywrightError, expect, sync_playwright

PM_MENU = ["Overview", "Deliveries", "Reviews", "Stock", "Catalog"]
SM_MENU = ["Overview", "Invoices", "Pricing", "Discounts", "Returns"]
# Controlled moderation UI cases (SCRUM-141) use a small route-mocked queue, 3 to a page.
# verify_purchasing_browser.py separately exercises real customer submissions and decisions against MySQL.
def moderation_comment(id, product, author, rating, body):
    return {"id": id, "productId": id - 900000, "productName": product, "authorName": author, "rating": rating,
            "body": body, "status": "Pending", "createdAt": f"2026-11-{id - 899990:02d}T13:00:00Z",
            "moderatedAt": None, "moderationNote": None}


REVIEWS = [
    moderation_comment(900001, "Browser check product A", "Browser Ayşe", 5, "First review"),
    moderation_comment(900002, "Browser check product B", "Browser Can", None, "Second review"),
    moderation_comment(900003, "Browser check product C", "Browser Deniz", 2, "Third review"),
    moderation_comment(900004, "Browser check product D", "Browser Ece", 4, "<b>not bold</b> <img src=x onerror=alert(1)>"),
]
MODERATION_PAGE = 3
LIST_ROUTE = re.compile(r"/api/product-management/comments\?")
DECISION_ROUTE = re.compile(r"/api/product-management/comments/(\d+)/decision$")


def no_sideways_scroll(page, where):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"{where} scrolls sideways"


def menu(page):
    return page.get_by_role("navigation", name="Management sections")


def menu_link(page, label):
    # Scoped to the panel menu: the header has its own Deliveries link for the product manager.
    return menu(page).get_by_role("link", name=label, exact=True)


def menu_labels(page):
    return [text.strip() for text in menu(page).locator(".admin-nav-link").all_inner_texts()]


def verify(url, assembly, executable=None):
    if urlparse(url).hostname not in ("localhost", "127.0.0.1"):
        raise ValueError("Admin verification is restricted to a disposable local server.")
    url = url.rstrip("/")
    assembly = Path(assembly).resolve()
    if not assembly.is_file():
        raise ValueError("Supply the built or published OnlineStore.dll for the trusted role-assignment fixture.")
    suffix = uuid.uuid4().hex
    password = secrets.token_urlsafe(24)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, **({"executable_path": executable} if executable else {}))
        contexts = {
            "customer": browser.new_context(viewport={"width": 1280, "height": 900}),
            "pm": browser.new_context(viewport={"width": 1280, "height": 900}),
            "sm": browser.new_context(viewport={"width": 1280, "height": 900}, reduced_motion="reduce"),
        }
        errors = []

        def post(context, path, body):
            # The login and register limit is 10 a minute per address and other checks share it: wait once on 429.
            for attempt in range(2):
                token = context.request.get(url + "/api/auth/csrf").json()["token"]
                response = context.request.post(url + path, data=body, headers={"X-CSRF-TOKEN": token})
                if response.status != 429 or attempt:
                    return response
                time.sleep(61)

        def new_page(context):
            page = context.new_page()
            page.on("pageerror", lambda error: errors.append(str(error)))
            return page

        try:
            for name, context in contexts.items():
                response = post(context, "/api/auth/register", {
                    "name": f"Admin check {name}", "email": f"admin-{name}-{suffix}@example.com",
                    "taxId": "10000000146", "homeAddress": "Browser check address", "password": password})
                assert response.status == 201, f"Fixture registration failed for {name}: {response.status}"
            for name, role in [("pm", "ProductManager"), ("sm", "SalesManager")]:
                subprocess.run(["dotnet", str(assembly), "--set-role", f"admin-{name}-{suffix}@example.com", role],
                               cwd=assembly.parent, env=os.environ.copy(), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
            # Registration does not sign in.
            for name in contexts:
                response = post(contexts[name], "/api/auth/login", {"email": f"admin-{name}-{suffix}@example.com", "password": password})
                assert response.status == 200, f"Login failed for {name}: {response.status}"

            # A customer cannot open the panel or any of its sections.
            page = new_page(contexts["customer"])
            for path in ["/manage", "/manage/reviews", "/manage/invoices"]:
                page.goto(url + path)
                expect(page.get_by_role("alert")).to_contain_text("ProductManager or SalesManager account is required")
                expect(page.locator(".admin-shell")).to_have_count(0)
            print("PASS: a customer gets the role message on /manage and its sections")

            # The moderation API itself (SCRUM-81): guests get 401, other roles 403, the product manager 200.
            comments = url + "/api/product-management/comments?status=Pending&afterId=0"
            guest = browser.new_context()
            assert guest.request.get(comments).status == 401, "a guest reached the moderation list"
            guest.close()
            for name in ["customer", "sm"]:
                assert contexts[name].request.get(comments).status == 403, f"{name} reached the moderation list"
                token = contexts[name].request.get(url + "/api/auth/csrf").json()["token"]
                response = contexts[name].request.post(url + "/api/product-management/comments/1/decision",
                                                        data={"decision": "Approve"}, headers={"X-CSRF-TOKEN": token})
                assert response.status == 403, f"{name} could post a decision: {response.status}"
            listed = contexts["pm"].request.get(comments)
            assert listed.status == 200 and set(listed.json()) == {"status", "comments", "nextAfterId"}, listed.status
            print("PASS: the moderation API answers 401 to a guest, 403 to a customer and a sales manager, 200 to a product manager")

            # Product manager: menu, skeleton while the dashboard loads, overview, sections.
            page = new_page(contexts["pm"])
            held = []
            page.route("**/api/product-management/dashboard", lambda route: held.append(route))
            page.goto(url + "/manage")
            expect(page.get_by_role("heading", level=1, name="Overview")).to_be_visible()
            assert menu_labels(page) == PM_MENU, menu_labels(page)
            expect(menu_link(page, "Overview")).to_have_attribute("aria-current", "page")
            skeleton = page.get_by_role("status", name="Loading low-stock products…")
            expect(skeleton).to_be_visible()
            expect(skeleton.locator(".ui-table-skeleton").first).to_be_visible()
            assert held, "The dashboard request was not made."
            held[0].continue_()
            page.unroute("**/api/product-management/dashboard")
            expect(skeleton).to_have_count(0)
            expect(page.locator(".admin-kpi")).to_have_count(3)
            assert page.locator(".admin-panels section").count() == 3
            no_sideways_scroll(page, "PM overview")
            print("PASS: product manager menu, aria-current, skeleton rows while loading, KPI cards and lists")

            for label, path, heading in [("Deliveries", "/manage/deliveries", "Deliveries"), ("Low stock", "/manage/low-stock", "Low stock")]:
                if label == "Low stock":
                    page.goto(url + path)  # Legacy link is supported but no longer appears in the menu.
                else:
                    menu_link(page, label).click()
                expect(page).to_have_url(url + path)
                expect(page.get_by_role("heading", level=1, name=heading)).to_be_visible()
                if label != "Low stock":
                    expect(menu_link(page, label)).to_have_attribute("aria-current", "page")
                expect(menu_link(page, "Overview")).not_to_have_attribute("aria-current", "page")
                expect(page.locator(".ui-table-frame").first).to_be_visible()
                expect(page.locator(".ui-table-frame--loading")).to_have_count(0)
                no_sideways_scroll(page, path)
            # SCRUM-243: the other manager's section says No access instead of opening the overview.
            page.goto(url + "/manage/invoices")
            expect(page).to_have_url(url + "/manage/invoices")
            expect(page.get_by_role("heading", level=1, name="No access")).to_be_visible()
            expect(page.get_by_role("alert")).to_contain_text("SalesManager account is required")
            expect(page.locator(".admin-nav")).to_have_count(0)
            print("PASS: product manager sections load, the menu marks the current one, and a sales section says No access")

            # SCRUM-173: compact delivery actions keep the existing versioned API contract.
            delivery = {"id": 900177, "orderId": 900177, "customerId": 1,
                        "address": "Demo delivery address", "status": "Processing", "paymentStatus": "Confirmed",
                        "createdAt": "2026-12-01T10:00:00Z", "deliveredAt": None, "version": "1",
                        "items": [{"productId": 1, "name": "Demo delivery product", "quantity": 1, "total": 100}],
                        "total": 100, "canShip": True, "canDeliver": False}
            delivery_posts = []
            def delivery_list(route):
                route.fulfill(status=200, json={"items": [delivery], "nextAfterId": None})
            def delivery_decision(route):
                body = route.request.post_data_json
                delivery_posts.append(body)
                assert body["version"] == delivery["version"]
                if len(delivery_posts) == 1:
                    route.fulfill(status=409, json={"title": "SECRET conflict detail"})
                    return
                target = body["status"]
                assert target in ("InTransit", "Delivered")
                delivery.update(status=target, version=str(int(delivery["version"]) + 1),
                                canShip=False, canDeliver=target == "InTransit",
                                deliveredAt="2026-12-04T10:00:00Z" if target == "Delivered" else None)
                route.fulfill(status=200, json=delivery)
            page.route("**/api/product-management/deliveries?*", delivery_list)
            page.route("**/api/product-management/deliveries/900177/status", delivery_decision)
            page.goto(url + "/manage/deliveries")
            shipping = page.get_by_role("button", name="Mark in transit", exact=True)
            shipping.click()
            # SCRUM-222: a 409 reloads the list at once and says why; the step is not sent again.
            expect(page.get_by_text("This delivery changed somewhere else. The list was refreshed.")).to_be_visible()
            expect(shipping).to_be_enabled()
            assert len(delivery_posts) == 1 and "SECRET" not in page.content()
            shipping.evaluate("b => { b.click(); b.click(); }")
            finish = page.get_by_role("button", name="Mark delivered", exact=True)
            expect(finish).to_be_visible()
            assert len(delivery_posts) == 2
            finish.click()
            expect(page.get_by_text("Complete", exact=True)).to_be_visible()
            expect(finish).to_have_count(0)
            assert len(delivery_posts) == 3
            page.reload()
            expect(page.get_by_text("Complete", exact=True)).to_be_visible()
            # SCRUM-232: the row's invoice buttons use the product manager's PDF address of its order. A PDF opens
            # in a new tab (View) or downloads with the invoice number (Download); a missing invoice is explained
            # on the row, the tab is closed again, and the delivery is not touched.
            invoice_calls = []
            def delivery_invoice(route):
                invoice_calls.append(route.request.url)
                if len(invoice_calls) == 3:
                    route.fulfill(status=404, json={"title": "SECRET missing invoice"})
                    return
                inline = "inline=true" in route.request.url
                route.fulfill(status=200, body=b"%PDF-1.7\n%%EOF\n", headers={"Content-Type": "application/pdf",
                    "Content-Disposition": f"{'inline' if inline else 'attachment'}; filename=INV-2026-900177.pdf"})
            page.route("**/api/product-management/invoices/900177*", delivery_invoice)
            view = page.get_by_role("button", name="View invoice for order #900177 (opens in a new tab)")
            view.focus()
            # Headless Chromium has no PDF viewer, so the tab's move to the PDF's blob address ends as a download
            # and the navigation is aborted (net::ERR_ABORTED). Either outcome shows the tab got the PDF.
            tab_downloads = []
            watch_tab = lambda tab: tab.on("download", lambda download: tab_downloads.append(download))
            page.context.on("page", watch_tab)
            with page.context.expect_page() as opened:
                page.keyboard.press("Enter")
            tab = opened.value
            expect(page.get_by_text("Invoice for order #900177 opened in a new tab.", exact=True)).to_be_visible()
            for _ in range(50):
                if tab_downloads or tab.url.startswith("blob:"):
                    break
                page.wait_for_timeout(100)
            assert tab_downloads or tab.url.startswith("blob:"), tab.url
            page.context.remove_listener("page", watch_tab)
            if not tab.is_closed():
                tab.close()
            download_button = page.get_by_role("button", name="Download invoice for order #900177 as PDF")
            download_button.focus()
            with page.expect_download() as saved:
                page.keyboard.press("Space")
            assert saved.value.suggested_filename == "INV-2026-900177.pdf"
            view.click()
            expect(page.get_by_role("alert")).to_contain_text("The invoice for order #900177 is not ready yet")
            assert len(page.context.pages) == 1 and "SECRET" not in page.content()
            assert invoice_calls[0].endswith("/api/product-management/invoices/900177?inline=true")
            assert invoice_calls[1].endswith("/api/product-management/invoices/900177") and len(delivery_posts) == 3
            page.unroute("**/api/product-management/invoices/900177*")
            print("PASS: delivery rows view and download the order's invoice by keyboard and explain a missing invoice")
            page.unroute("**/api/product-management/deliveries?*")
            page.unroute("**/api/product-management/deliveries/900177/status")
            print("PASS: compact delivery actions refresh and explain after 409, send once on double click, and remove terminal actions")

            # Review moderation (SCRUM-141) against a mocked queue: list pages, approve, reject, 409, empty queue.
            queue = {review["id"]: dict(review) for review in REVIEWS}
            decisions = []

            def list_comments(route):
                query = dict(part.split("=", 1) for part in route.request.url.split("?", 1)[1].split("&"))
                assert query.get("status") == "Pending", query
                after = int(query["afterId"])
                rest = sorted((review for id, review in queue.items() if id > after), key=lambda review: review["id"])
                page_rows = rest[:MODERATION_PAGE]
                more = len(rest) > MODERATION_PAGE
                route.fulfill(status=200, json={"status": "Pending", "comments": page_rows,
                                                "nextAfterId": page_rows[-1]["id"] if more else None})

            def decide_comment(route):
                request = route.request
                id = int(DECISION_ROUTE.search(request.url).group(1))
                decisions.append((id, request.method, request.post_data_json, bool(request.headers.get("x-csrf-token"))))
                if id == 900003:  # another manager decided it first
                    queue.pop(id, None)
                    route.fulfill(status=409, json={"title": "SECRET conflict detail"})
                    return
                review = queue.pop(id)
                status = "Approved" if request.post_data_json["decision"] == "Approve" else "Rejected"
                route.fulfill(status=200, json={**review, "status": status, "moderatedAt": "2026-11-20T10:00:00Z"})

            def dashboard_from_queue(route):
                try:
                    data = route.fetch().json()
                    data["commentsWaitingForApproval"] = [
                        {key: review[key] for key in ("id", "productId", "productName", "body", "createdAt")}
                        for review in sorted(queue.values(), key=lambda review: review["id"])]
                    route.fulfill(status=200, json=data)
                except PlaywrightError as error:
                    # The route is removed and the next page opens while this answer is still in flight; the
                    # late answer is for a page that is gone. Any other browser error still fails the check.
                    if "already handled" not in str(error):
                        raise

            page.route(LIST_ROUTE, list_comments)
            page.route(DECISION_ROUTE, decide_comment)
            page.route("**/api/product-management/dashboard", dashboard_from_queue)
            page.goto(url + "/manage/reviews")
            rows = page.locator(".admin-review")
            expect(rows).to_have_count(3)
            expect(rows.nth(0)).to_contain_text("Browser Ayşe")
            expect(rows.nth(0)).to_contain_text("5 out of 5 stars")
            expect(rows.nth(1)).to_contain_text("No rating")
            page.get_by_role("button", name="Load more reviews").click()
            expect(rows).to_have_count(4)
            expect(page.get_by_role("button", name="Load more reviews")).to_have_count(0)
            assert len({rows.nth(index).get_attribute("data-id") for index in range(4)}) == 4, "a review is listed twice"
            expect(rows.nth(3).locator(".admin-review-body")).to_have_text("<b>not bold</b> <img src=x onerror=alert(1)>")
            assert rows.nth(3).locator("b, img").count() == 0, "comment text was rendered as HTML"
            print("PASS: the queue lists product, author, rating or 'No rating', text and date; 'Load more' adds the next page once; text is never HTML")

            live = page.locator(".admin-reviews[aria-live='polite']")
            row = lambda id: page.locator(f".admin-review[data-id='{id}']")
            row(900001).get_by_role("button", name="Approve review").click()
            approved = row(900001).get_by_role("button", name="Review approved")
            expect(approved).to_be_visible()
            expect(approved).to_have_attribute("aria-disabled", "true")
            expect(row(900001).locator(".admin-reject")).to_be_hidden()
            approved.click(force=True)  # a second click must not start another decision,
            row(900001).locator(".admin-reject").dispatch_event("click")  # nor a click on the other button
            expect(live).to_contain_text("Review approved: Browser check product A")
            expect(row(900001)).to_have_count(0)
            expect(rows).to_have_count(3)
            assert decisions == [(900001, "POST", {"decision": "Approve"}, True)], decisions
            print("PASS: Approve sends one POST with X-CSRF-TOKEN, turns into 'Review approved', announces it and removes only that row")

            row(900002).get_by_role("button", name="Reject review").click()
            expect(row(900002).get_by_role("button", name="Review rejected")).to_be_visible()
            expect(row(900002).locator(".admin-accept")).to_be_hidden()
            expect(live).to_contain_text("Review rejected: Browser check product B")
            expect(row(900002)).to_have_count(0)
            expect(rows).to_have_count(2)
            assert decisions[1:] == [(900002, "POST", {"decision": "Reject"}, True)], decisions
            print("PASS: Reject runs the same flow, says 'Review rejected' and removes only that row")

            row(900003).get_by_role("button", name="Approve review").click()
            expect(page.get_by_role("alert").filter(has_text="Another manager already decided this review").first).to_be_visible()
            expect(rows).to_have_count(1)
            expect(row(900004)).to_have_count(1)
            assert [decision[0] for decision in decisions].count(900003) == 1, "a 409 was retried"
            assert "SECRET" not in page.content()
            print("PASS: a 409 says another manager decided first, refreshes the list and is not retried; the error body is not shown")

            menu_link(page, "Overview").click()
            expect(page.locator(".admin-kpi").nth(2).locator(".admin-kpi-value .admin-sr")).to_have_text("1")
            reviews_panel = page.locator("section[aria-labelledby='pm-reviews']")
            expect(reviews_panel).to_contain_text("Browser check product D")
            for product in ["Browser check product A", "Browser check product B", "Browser check product C"]:
                expect(reviews_panel).not_to_contain_text(product)
            print("PASS: the Overview's 'Reviews to approve' card and panel no longer show decided reviews")

            menu_link(page, "Reviews").click()
            row(900004).get_by_role("button", name="Reject review").click()
            expect(page.get_by_role("status").filter(has_text="No review is waiting for approval.")).to_be_visible()
            page.reload()
            expect(page.get_by_role("status").filter(has_text="No review is waiting for approval.")).to_be_visible()
            expect(rows).to_have_count(0)
            for pattern in [LIST_ROUTE, DECISION_ROUTE, "**/api/product-management/dashboard"]:
                page.unroute(pattern)
            print("PASS: deciding the last review, or opening an empty queue, shows 'No review is waiting for approval.'")

            # Mobile: the menu is a disclosure at the top.
            page.set_viewport_size({"width": 375, "height": 812})
            page.goto(url + "/manage")
            toggle = page.get_by_role("button", name=re.compile("^Menu"))
            expect(toggle).to_have_attribute("aria-expanded", "false")
            expect(menu_link(page, "Stock")).to_be_hidden()
            box = toggle.bounding_box()
            assert box["height"] >= 44, box
            toggle.click()
            expect(toggle).to_have_attribute("aria-expanded", "true")
            menu_link(page, "Stock").click()
            expect(page).to_have_url(url + "/manage/stock")
            expect(toggle).to_have_attribute("aria-expanded", "false")
            for path in ["/manage", "/manage/deliveries", "/manage/reviews", "/manage/low-stock"]:
                page.goto(url + path)
                expect(page.locator(".ui-table-frame--loading")).to_have_count(0)
                no_sideways_scroll(page, f"375px {path}")
            print("PASS: below 768px the menu is a 44px disclosure that closes after a choice; no sideways scroll at 375px")

            # Sales manager, with reduced motion: menu, KPIs at their final value at once, sections.
            page = new_page(contexts["sm"])
            page.goto(url + "/manage")
            expect(page.get_by_role("heading", level=1, name="Overview")).to_be_visible()
            assert menu_labels(page) == SM_MENU, menu_labels(page)
            kpis = page.locator(".admin-kpi")
            expect(kpis).to_have_count(4)
            for index in range(4):
                shown = kpis.nth(index).locator(".admin-kpi-value [aria-hidden='true']").inner_text()
                final = kpis.nth(index).locator(".admin-kpi-value .admin-sr").inner_text()
                assert shown == final, (shown, final)
            assert "₺" in kpis.first.inner_text()
            assert page.locator(".admin-kpi").first.evaluate("element => getComputedStyle(element).animationName") == "none"
            no_sideways_scroll(page, "SM overview")
            for label, path in [("Invoices", "/manage/invoices"), ("Pricing", "/manage/pricing"), ("Discounts", "/manage/discounts"),
                                ("Returns", "/manage/returns")]:
                menu_link(page, label).click()
                expect(page).to_have_url(url + path)
                expect(menu_link(page, label)).to_have_attribute("aria-current", "page")
                expect(page.locator(".ui-table-frame--loading")).to_have_count(0)
                no_sideways_scroll(page, path)
            page.goto(url + "/manage/reviews")
            expect(page).to_have_url(url + "/manage/reviews")
            expect(page.get_by_role("heading", level=1, name="No access")).to_be_visible()
            expect(page.get_by_role("alert")).to_contain_text("ProductManager account is required")
            page.goto(url + "/manage")
            expect(page.get_by_role("heading", level=1, name="Overview")).to_be_visible()
            print("PASS: sales manager menu, final KPI values at once with reduced motion, invoices, pricing and discounts")

            # SCRUM-172: the period chips write ?days= (the default 30 leaves the URL clean) and load that period.
            chips = page.get_by_role("group", name="Period")
            expect(chips.get_by_role("button", name="30 days")).to_have_attribute("aria-pressed", "true")
            with page.expect_response(lambda response: "/api/sales/dashboard?" in response.url and response.status == 200):
                chips.get_by_role("button", name="7 days").click()
            expect(page).to_have_url(url + "/manage?days=7")
            expect(chips.get_by_role("button", name="7 days")).to_have_attribute("aria-pressed", "true")
            expect(page.locator(".admin-lead").first).to_contain_text("The last 7 days")
            chips.get_by_role("button", name="30 days").click()
            expect(page).to_have_url(url + "/manage")
            print("PASS: the Overview's period chips set ?days=7 and go back to /manage for the default 30 days")

            # SCRUM-223: invalid drafts cannot leave an unrelated list/total visible; paging can reach the last page.
            invoice_pages = []
            def invoice_page(route):
                query = parse_qs(urlparse(route.request.url).query)
                number = int(query.get("page", ["1"])[0]); invoice_pages.append(number)
                route.fulfill(json={"from": query["from"][0], "to": query["to"][0], "currencyCode": "TRY",
                    "count": 75, "total": 7500, "page": number, "pageSize": 25, "totalPages": 3,
                    "invoices": [{"orderId": 990223, "invoiceNumber": "INV-2026-990223", "issuedAt": "2026-12-01T10:00:00Z",
                        "customerName": "Sales feedback fixture", "total": 100, "currencyCode": "TRY",
                        "pdfUrl": "/api/sales/invoices/990223"}]})
            invoice_pattern = re.compile(r"/api/sales/invoices\?")
            page.route(invoice_pattern, invoice_page)
            page.goto(url + "/manage/invoices")
            expect(page.locator(".admin-invoice-day")).to_have_count(1)
            page.get_by_label("From", exact=True).fill("2026-12-08")
            page.get_by_label("To", exact=True).fill("2026-12-01")
            before_invalid = len(invoice_pages)
            page.get_by_role("button", name="Show", exact=True).click()
            expect(page.get_by_role("alert")).to_contain_text("on or after")
            expect(page.locator(".admin-invoice-day")).to_have_count(0)
            expect(page.locator("#invoices-summary")).to_have_count(0)
            assert len(invoice_pages) == before_invalid
            page.get_by_label("To", exact=True).fill("2026-12-09")
            page.get_by_role("button", name="Show", exact=True).click()
            expect(page.locator(".admin-invoice-day")).to_have_count(1)
            page.get_by_role("button", name="Go to the last page", exact=True).click()
            expect(page.locator(".admin-invoices-pages")).to_contain_text("Page 3 of 3")
            expect(page.get_by_role("button", name="Go to the last page", exact=True)).to_be_disabled()
            assert invoice_pages[-1] == 3
            no_sideways_scroll(page, "invoice last-page controls")
            page.unroute(invoice_pattern, invoice_page)
            print("PASS: invalid invoice dates hide previous results and totals without a request; last page navigation works")

            # Controlled pricing product already has a 20% running campaign.
            pricing_pattern = re.compile(r"/api/sales/products\?")
            def pricing_page(route):
                route.fulfill(json={"products": [{"id": 990223, "name": "Campaign overlap fixture", "model": "Fixture",
                    "stockQuantity": 5, "isActive": True, "listPrice": 1050, "price": 840, "discountRate": 0.2}],
                    "nextAfterId": None})
            page.route(pricing_pattern, pricing_page)

            # Pricing: ticking a product shows the bulk bar; its side sheet takes focus and gives it back on Escape.
            # Nothing is submitted here.
            page.goto(url + "/manage/pricing")
            page.get_by_role("button", name=re.compile("^All products")).click()
            page.locator("tbody .admin-check:not(:disabled)").first.check()
            expect(page.get_by_role("status").filter(has_text="1 product selected")).to_be_attached()
            opener = page.locator(".admin-bulk").get_by_role("button", name="Create discount")
            opener.click()
            sheet = page.locator("dialog[open]")
            expect(sheet.get_by_role("heading", name="Discount for 1 product")).to_be_visible()
            expect(sheet.get_by_label("Name", exact=True)).to_be_focused()
            sheet.get_by_label("Name", exact=True).fill("Discard this draft")
            sheet.get_by_label("Discount (%)", exact=True).fill("5")
            sheet.get_by_label("Starts (optional)", exact=True).fill("2030-12-01T10:00")
            sheet.get_by_label("Ends", exact=True).fill("2030-12-02T10:00")
            expect(sheet.locator(".admin-preview")).to_contain_text("A higher 20% discount is already running")
            page.keyboard.press("Escape")
            expect(page.locator("dialog[open]")).to_have_count(0)
            expect(opener).to_be_focused()
            opener.click()
            for label in ["Name", "Discount (%)", "Starts (optional)", "Ends"]:
                expect(page.locator("dialog[open]").get_by_label(label, exact=True)).to_have_value("")
            page.locator("dialog[open]").get_by_role("button", name="Cancel", exact=True).click()
            page.unroute(pricing_pattern, pricing_page)
            no_sideways_scroll(page, "pricing with a selection")
            print("PASS: Pricing's bulk bar opens the discount sheet, which focuses Name and returns focus on Escape")

            # Discounts, against a route-mocked list so nothing is cancelled for real: the card's Cancel asks first,
            # Escape keeps the discount, and confirming moves it to the history and focuses that heading.
            starts = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - 86400))
            ends = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() + 5 * 86400))
            mocked = {"id": 990001, "name": "Browser check discount", "rate": 0.1, "startsAt": starts, "endsAt": ends,
                      "status": "Active", "cancelledAt": None, "productIds": [1, 2], "createdAt": starts}
            cancels = []

            def discounts_route(route):
                if route.request.method == "POST":
                    cancels.append(route.request.url)
                    route.fulfill(json={**mocked, "status": "Cancelled", "cancelledAt": ends})
                else:
                    route.fulfill(json={"discounts": [mocked], "nextBeforeId": None})

            discounts_pattern = re.compile(r"/api/sales/discounts(\?beforeId=\d+|/990001/cancel)$")
            page.route(discounts_pattern, discounts_route)
            page.goto(url + "/manage/discounts")
            expect(page.locator(".admin-lead").first).to_have_text("1 running · 0 scheduled")
            cancel = page.get_by_role("button", name="Cancel Browser check discount")
            cancel.click()
            dialog = page.locator("dialog[open]")
            expect(dialog.get_by_role("heading", name="Cancel “Browser check discount”?")).to_be_visible()
            expect(dialog).to_contain_text("2 products lose this discount now.")
            expect(dialog.get_by_role("button", name="Keep discount")).to_be_focused()
            page.keyboard.press("Escape")
            expect(page.locator("dialog[open]")).to_have_count(0)
            expect(cancel).to_be_focused()
            assert not cancels, cancels
            cancel.click()
            page.locator("dialog[open]").get_by_role("button", name="Cancel discount").click()
            expect(page.locator("dialog[open]")).to_have_count(0)
            expect(page.get_by_role("heading", name="History")).to_be_focused()
            expect(page.get_by_text("No discount is running")).to_be_visible()
            expect(page.locator(".admin-discounts-history tbody")).to_contain_text("Cancelled")
            assert len(cancels) == 1, cancels
            page.unroute(discounts_pattern, discounts_route)
            print("PASS: cancelling a discount asks first, Escape keeps it, and a confirmed cancel moves it to the history")

            # Returns (SCRUM-239), against a route-mocked queue so nothing is refunded for real: Approve opens a receipt
            # confirmation, Cancel and Escape send nothing, confirm stays locked until the box is ticked and while the
            # request is on its way, one POST is sent, and a 409 shows a safe message and reloads instead of resending.
            queued = {"id": 990041, "orderId": 990141, "productId": 3, "productName": "Return check product",
                      "customerName": "Browser Ayşe", "quantity": 2, "unitPrice": 850.0, "listUnitPrice": 1000.0,
                      "discountRate": 0.15, "refundAmount": 1700.0, "reason": "Broken", "status": "Requested",
                      "purchasedAt": starts, "requestedAt": starts, "reviewedAt": None, "reviewNote": None,
                      "refundedAt": None}
            approvals = []
            returns_state = {"mode": "ok", "held": None}

            def returns_route(route):
                if route.request.method == "GET":
                    rows = [] if returns_state["mode"] == "decided" else [queued]
                    route.fulfill(json={"items": rows, "nextBeforeId": None})
                    return
                approvals.append(route.request.headers.get("x-csrf-token"))
                if returns_state["mode"] == "conflict":
                    returns_state["mode"] = "decided"
                    route.fulfill(status=409, json={"title": "SECRET conflict detail"})
                else:
                    returns_state["held"] = route

            returns_pattern = re.compile(r"/api/sales/returns(\?.*|/990041/approve)$")
            page.route(returns_pattern, returns_route)
            page.goto(url + "/manage/returns")
            approve = page.get_by_role("button", name="Approve return #990041")
            approve.click()
            dialog = page.locator("dialog[open]")
            expect(dialog.get_by_role("heading", name="Approve return #990041?")).to_be_visible()
            expect(dialog).to_contain_text("Browser Ayşe (order #990141)")
            expect(dialog).to_contain_text("2 × Return check product")
            expect(dialog).to_contain_text("₺1.700,00")
            expect(dialog).to_contain_text("2 × ₺850,00 paid each after 15% off")
            received = dialog.get_by_role("checkbox", name="I confirm the returned product has been physically received.")
            expect(received).to_be_focused()
            expect(dialog.get_by_role("button", name="Approve and refund")).to_be_disabled()
            dialog.get_by_role("button", name="Cancel").click()
            expect(page.locator("dialog[open]")).to_have_count(0)
            approve.click()
            page.keyboard.press("Escape")
            expect(page.locator("dialog[open]")).to_have_count(0)
            expect(approve).to_be_focused()
            assert not approvals, approvals
            page.keyboard.press("Enter")
            page.keyboard.press("Space")
            confirm = page.locator("dialog[open]").get_by_role("button", name="Approve and refund")
            confirm.focus()
            page.keyboard.press("Enter")
            pending = page.locator("dialog[open]").get_by_role("button", name="Approving…")
            expect(pending).to_be_disabled()
            # The route handler runs when the request reaches the browser, a moment after the button turns pending:
            # wait for that first POST, then try to send again and give a wrong second POST time to show up.
            deadline = time.monotonic() + 10
            while not approvals and time.monotonic() < deadline:
                page.wait_for_timeout(100)
            page.keyboard.press("Enter")
            page.keyboard.press("Escape")
            expect(page.locator("dialog[open]")).to_have_count(1)
            page.wait_for_timeout(500)
            assert len(approvals) == 1 and approvals[0], list(approvals)
            returns_state["held"].fulfill(json={"request": {**queued, "status": "Approved", "reviewedAt": ends,
                                                            "refundedAt": ends},
                                                "alreadyDecided": False, "stockRestored": 2, "refunded": 1700.0})
            expect(page.locator("dialog[open]")).to_have_count(0)
            expect(page.get_by_text("Return #990041 approved")).to_have_text(
                "Return #990041 approved: 2 back in stock, ₺1.700,00 refunded to Browser Ayşe.")
            print("PASS: Approve asks for receipt first, Cancel and Escape send nothing, and confirming sends one POST")

            returns_state["mode"] = "conflict"
            approvals.clear()
            page.goto(url + "/manage/returns")
            page.get_by_role("button", name="Approve return #990041").click()
            page.locator("dialog[open]").get_by_role("checkbox").check()
            page.locator("dialog[open]").get_by_role("button", name="Approve and refund").click()
            expect(page.locator("dialog[open]")).to_have_count(0)
            expect(page.get_by_role("alert")).to_have_text(
                "Another decision was already made for this return. The list was refreshed.")
            expect(page.get_by_text("No return is waiting for a decision.")).to_be_visible()
            assert "SECRET" not in page.content()
            assert len(approvals) == 1, approvals
            page.unroute(returns_pattern, returns_route)
            print("PASS: a 409 on approval shows a safe message and reloads the queue without sending again")

            # SCRUM-245: when a list cannot be read, the page shows the error and its retry button, never an empty state
            # that would claim there is nothing to show.
            failing = re.compile(r"/api/sales/(returns|products)")
            fail_read = lambda route: route.fulfill(status=500, json={"title": "Server error"})
            page.route(failing, fail_read)
            for path, empty_text in (("/manage/returns", "No return is waiting for a decision."),
                                     ("/manage/pricing", "Every loaded product has a price.")):
                page.goto(url + path)
                expect(page.get_by_text("The request could not be completed. Please try again.")).to_be_visible()
                expect(page.get_by_role("button", name="Try again")).to_be_visible()
                expect(page.get_by_text(empty_text)).to_have_count(0)
                no_sideways_scroll(page, path)
            page.unroute(failing, fail_read)
            page.goto(url + "/manage/returns")
            expect(page.get_by_role("button", name="Try again")).to_have_count(0)
            print("PASS: a failed list read shows a readable error with Try again and no empty state")

            assert not errors, errors
            print("PASS: no browser exceptions")
        finally:
            browser.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:5200")
    parser.add_argument("--operator-assembly", required=True)
    parser.add_argument("--browser-executable")
    args = parser.parse_args()
    verify(args.url, args.operator_assembly, args.browser_executable)


if __name__ == "__main__":
    main()
