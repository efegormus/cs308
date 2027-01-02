#!/usr/bin/env python3
"""Exercise the hosted React purchasing flow against a disposable local development database."""
import argparse
from datetime import datetime
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import time
from progress_demo_checks import invoice_proof, review_proof
from urllib.parse import urlparse, urlencode
import uuid

from playwright.sync_api import expect, sync_playwright


def wishlist_badge_proof(page, url, product, products):
    """SCRUM-196: the header's wishlist link counts the signed-in customer's wishlist and its bubble bumps on a change."""
    start = page.url  # The order receipt; the delivery steps after this proof use it again.
    link = page.locator(".site-header .site-wishlist")
    badge = link.locator(".site-wishlist-count")

    def add_on_product_page(reduced=False):
        page.goto(url + f'/product?id={product["id"]}')
        expect(link).to_have_attribute("aria-label", "Wishlist, 0 items")
        expect(badge).to_have_count(0)
        heart = page.get_by_role("button", name="Save to wishlist", exact=True)
        expect(heart).to_have_attribute("aria-pressed", "false")
        heart.click()
        # SCRUM-185: a copy of the heart flies to the header icon (not with reduced motion); the bubble bumps on landing.
        expect(page.locator(".fly-copy")).to_have_count(0 if reduced else 1)
        expect(heart).to_have_attribute("aria-pressed", "true")
        expect(link).to_have_attribute("aria-label", "Wishlist, 1 item")
        expect(badge).to_have_text("1")
        expect(badge).to_have_class(re.compile(r"\bis-bumping\b"))
        expect(page.locator(".fly-copy")).to_have_count(0)
        return badge.evaluate("node => getComputedStyle(node).animationName")

    def remove_on_wishlist_page():
        page.goto(url + "/wishlist")
        expect(badge).to_have_text("1")
        page.get_by_role("button", name=f'Remove {product["name"]} from wishlist', exact=True).click()
        expect(link).to_have_attribute("aria-label", "Wishlist, 0 items")
        expect(badge).to_have_count(0)

    assert add_on_product_page() == "site-header-badge-bump"
    remove_on_wishlist_page()
    page.emulate_media(reduced_motion="reduce")
    try:
        assert add_on_product_page(reduced=True) == "none", "the bubble must not bump with reduced motion"
        remove_on_wishlist_page()
    finally:
        page.emulate_media(reduced_motion="no-preference")
    many = [{"productId": product["id"], "addedAt": "2026-12-07T10:00:00Z", "product": products[0]}] * 120
    page.route("**/api/customer/wishlist", lambda route: route.fulfill(status=200, json=many))
    try:
        page.goto(url + "/products")
        expect(link).to_have_attribute("aria-label", "Wishlist, 120 items")
        expect(badge).to_have_text("99+")
        expect(badge).not_to_have_class(re.compile(r"\bis-bumping\b"))
    finally:
        page.unroute("**/api/customer/wishlist")
    page.goto(start)
    print("PASS: the header wishlist count follows add and remove, bumps only with motion allowed and stops at 99+")


def card_heart_proof(page, url, product):
    """SCRUM-184: a customer's card hearts. /products and the home page each send one wishlist request (the header's
    count and every heart share it); the heart starts empty, a save flies to the header, whose bubble bumps once on
    landing, and a second press removes the product again."""
    start = page.url
    wishlist_gets = []
    on_request = lambda request: wishlist_gets.append(request.url) if request.method == "GET"         and request.url.split("?")[0].endswith("/api/customer/wishlist") else None
    page.on("request", on_request)
    hearts = page.locator(".product-card .card-heart-button")
    try:
        for path in ("/products", "/"):
            wishlist_gets.clear()
            page.goto(url + path)
            expect(hearts.first).to_be_enabled()
            page.wait_for_load_state("networkidle")
            assert hearts.count() > 1 and len(wishlist_gets) == 1, (path, hearts.count(), wishlist_gets)
        page.goto(url + "/products?" + urlencode({"search": product["name"]}))
        card = page.locator(".product-card").filter(has=page.get_by_role("heading", name=product["name"], exact=True))
        heart = card.locator(".card-heart-button")
        expect(heart).to_have_attribute("aria-label", f'Save {product["name"]} to wishlist')
        expect(heart).to_have_attribute("aria-pressed", "false")
        badge = page.locator(".site-header .site-wishlist-count")
        expect(badge).to_have_count(0)
        expect(heart).to_be_enabled()
        page.wait_for_load_state("networkidle")  # the pictures, so the card's height is final
        page.evaluate("""() => { window.__wishlistBumps = 0; document.addEventListener('animationstart', event => {
            if (event.animationName === 'site-header-badge-bump' && event.target.closest('.site-wishlist')) window.__wishlistBumps += 1;
        }, true); }""")
        height = card.evaluate("node => node.getBoundingClientRect().height")
        heart.click()
        expect(page.locator(".fly-copy")).to_have_count(1)
        expect(heart).to_have_attribute("aria-pressed", "true")
        expect(heart).to_have_attribute("aria-label", f'Remove {product["name"]} from wishlist')
        expect(badge).to_have_text("1")
        expect(page.locator(".fly-copy")).to_have_count(0)
        page.wait_for_timeout(2500)  # past the hold's grace, so a late count reload would have bumped again
        assert page.evaluate("window.__wishlistBumps") == 1, page.evaluate("window.__wishlistBumps")
        assert abs(card.evaluate("node => node.getBoundingClientRect().height") - height) < 0.5, "the heart must not change the card's height"
        heart.click()
        expect(heart).to_have_attribute("aria-pressed", "false")
        expect(badge).to_have_count(0)
    finally:
        page.remove_listener("request", on_request)
    page.goto(start)
    print("PASS: card hearts: one wishlist request on /products and on the home page, save flies and bumps once, remove")


def verify(url, assembly, executable=None, report=None, smtp_url=None):
    if urlparse(url).hostname not in ("localhost", "127.0.0.1"):
        raise ValueError("Purchasing verification is restricted to a disposable local server.")
    url = url.rstrip("/")
    assembly = Path(assembly).resolve()
    if not assembly.is_file():
        raise ValueError("Supply the published OnlineStore.dll for the trusted role-assignment fixture.")
    suffix = uuid.uuid4().hex
    password = secrets.token_urlsafe(24)
    fixture = {"users": [], "orders": []}
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, **({"executable_path": executable} if executable else {}))
        customer = browser.new_context(viewport={"width": 375, "height": 812})
        manager = browser.new_context(viewport={"width": 1440, "height": 1000})

        def post(context, path, body):
            for attempt in range(2):
                token = context.request.get(url + "/api/auth/csrf").json()["token"]
                response = context.request.post(url + path, data=body, headers={"X-CSRF-TOKEN": token})
                if response.status != 429 or attempt:
                    return response
                time.sleep(61)


        try:
            for context, prefix in [(customer, "buyer"), (manager, "manager")]:
                response = post(context, "/api/auth/register", {
                    "name": f"{prefix} Browser", "email": f"{prefix}-{suffix}@example.com",
                    "taxId": "10000000146", "homeAddress": "<img src=x onerror=alert(1)> Original browser address", "password": password
                })
                assert response.status == 201, "Fixture registration failed."
                fixture["users"].append(response.json()["id"])
            # No role-setting HTTP route exists. Use the existing trusted operator command, as documented.
            subprocess.run(["dotnet", str(assembly), "--set-role", f"manager-{suffix}@example.com", "ProductManager"],
                           cwd=assembly.parent, env=os.environ.copy(), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
            products = customer.request.get(url + "/api/products").json()
            product = next((item for item in products if item["stockQuantity"] >= 3 and item.get("listPrice", item["price"]) > item["price"]),
                           next(item for item in products if item["stockQuantity"] >= 3))
            second = next(item for item in products if item["stockQuantity"] >= 3 and item["id"] != product["id"])
            fixture.update(productId=product["id"], originalStock=product["stockQuantity"])
            assert post(customer, "/api/cart/items", {"productId": product["id"], "quantity": 1}).status == 200
            assert post(customer, "/api/cart/items", {"productId": second["id"], "quantity": 1}).status == 200
            page = customer.new_page()
            errors, dialogs, checkout_posts = [], [], []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("dialog", lambda dialog: (dialogs.append(dialog.message), dialog.dismiss()))
            page.on("request", lambda request: checkout_posts.append(1)
                    if request.method == "POST" and request.url.split("?")[0].endswith("/api/customer/checkout") else None)
            # Compare the same server-owned price across all published shopping surfaces.
            money = lambda value: page.evaluate("value => new Intl.NumberFormat('tr-TR', {style:'currency', currency:'TRY'}).format(value)", value)
            page.goto(url + "/products?" + urlencode({"search": product["name"]}))
            tile = page.locator(".product-card").filter(has=page.get_by_role("heading", name=product["name"], exact=True))
            expect(tile.locator(".price-current")).to_have_text(money(product["price"]))
            if product.get("listPrice", product["price"]) > product["price"]:
                expect(tile.locator(".price-original")).to_have_text(money(product["listPrice"]))
            page.goto(url + f'/product?id={product["id"]}')
            expect(page.locator(".product-detail .price-current")).to_have_text(money(product["price"]))
            page.goto(url + "/cart")
            cart_row = page.locator(".cart-line").filter(has=page.get_by_role("link", name=product["name"], exact=True))
            expect(cart_row.locator(".price-current")).to_have_text(money(product["price"]))
            page.goto(url + "/checkout")
            expect(page).to_have_url(re.compile(r"/login\?returnUrl="))
            expect(page.locator("#login-form")).to_be_visible()
            page.locator("#email").fill(f"buyer-{suffix}@example.com")
            page.locator("#password").fill(password)
            page.locator("#submit").click()
            expect(page).to_have_url(url + "/checkout")
            expect(page.locator("#checkout-form")).to_be_visible()
            expect(page.locator("#lines")).to_contain_text(product["name"])
            cart = customer.request.get(url + "/api/cart").json()
            quote = customer.request.get(url + "/api/customer/checkout").json()
            assert next(line for line in cart["items"] if line["productId"] == product["id"])["unitPrice"] == product["price"]
            assert next(line for line in quote["items"] if line["productId"] == product["id"])["unitPrice"] == product["price"]
            assert cart["total"] == quote["total"]
            expect(page.locator("#total")).to_have_text(money(quote["total"]))
            print("PASS: published catalog/detail/cart/checkout agree on the effective unit price and total")
            expect(page.locator("#address")).to_contain_text("<img src=x onerror=alert(1)>")
            assert page.locator("#address img").count() == 0
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

            def fill(number):
                page.locator("#number").fill(number)
                page.locator("#expiry-month").fill("12")
                page.locator("#expiry-year").fill(str(datetime.now().year + 1))
                page.locator("#security-code").fill("123")

            assert post(customer, f'/api/customer/products/{product["id"]}/review', {"rating": 5}).status == 403
            fill("4000000000000002")
            page.locator("#purchase").click()
            expect(page.get_by_role("alert")).to_contain_text("declined")
            expect(page.locator("#number")).to_have_value("")
            fill("4242424242424242")
            # Two immediate submits must still produce just one confirmed checkout request.
            page.locator("#checkout-form").evaluate("form => { form.requestSubmit(); form.requestSubmit(); }")
            expect(page).to_have_url(re.compile(r"/order-confirmation\?orderId="))
            expect(page.locator("#receipt")).to_be_visible()
            expect(page.locator("#order-status")).to_contain_text("Processing · Payment: Confirmed")
            order = int(page.url.split("orderId=")[1])
            fixture["orders"].append(order)
            assert len(checkout_posts) == 2, "A double submit duplicated the purchase POST."
            expect(page.locator("#invoice")).to_be_visible()
            expect(page.get_by_role("link", name="View invoice")).to_have_count(1)
            pdf = customer.request.get(url + page.locator("#invoice").get_attribute("href"))
            assert pdf.status == 200 and pdf.headers["content-type"] == "application/pdf"
            assert pdf.body().startswith(b"%PDF")
            invoice_proof(page, customer, manager, browser, url, order, product, smtp_url, f"buyer-{suffix}@example.com")
            page.reload()
            expect(page.locator("#receipt")).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            print("PASS: hosted React guest cart → login → automatic merge → decline/success → protected PDF; double-submit protection, mobile layout and deep-link refresh")
            wishlist_badge_proof(page, url, product, products)
            card_heart_proof(page, url, product)

            assert post(manager, "/api/auth/login", {"email": f"manager-{suffix}@example.com", "password": password}).status == 200
            staff = manager.new_page()
            staff.on("pageerror", lambda error: errors.append(str(error)))
            staff.goto(url + "/products")
            expect(staff.locator(".product-card").first).to_be_visible()
            expect(staff.locator(".card-heart-button")).to_have_count(0)  # SCRUM-184: staff have no wishlist
            staff.goto(url + "/deliveries")
            expect(staff).to_have_url(url + "/manage/deliveries")
            # Scope to the order label itself: adjacent cells concatenate in row textContent,
            # so a regex word boundary after the ID can disappear before the customer's name.
            card = staff.locator("tbody tr").filter(has=staff.get_by_text(f"Order #{order}", exact=True))
            expect(card).to_be_visible()
            staff.route("**/api/product-management/deliveries/*/status", lambda route: route.fulfill(status=409, json={"title": "stale version"}))
            card.get_by_role("button", name="Mark in transit").click()
            # SCRUM-222: a 409 reloads the deliveries at once and says why; the step is not sent again.
            expect(staff.get_by_text("This delivery changed somewhere else. The list was refreshed.")).to_be_visible()
            expect(card.get_by_role("button", name="Mark in transit")).to_be_enabled()
            staff.unroute("**/api/product-management/deliveries/*/status")
            card.get_by_role("button", name="Mark in transit").click()
            expect(card).to_contain_text("In transit")
            page.reload()
            expect(page.locator("#order-status")).to_contain_text("InTransit")
            card.get_by_role("button", name="Mark delivered").click()
            expect(card).to_contain_text("Delivered")
            # SCRUM-232: a delivered row keeps only its invoice buttons; no delivery step is left.
            expect(card.get_by_role("button", name=re.compile(r"^Mark "))).to_have_count(0)
            expect(card.locator("button")).to_have_count(2)
            expect(card.get_by_role("button", name=f"View invoice for order #{order} (opens in a new tab)")).to_be_visible()
            expect(card.get_by_role("button", name=f"Download invoice for order #{order} as PDF")).to_be_visible()
            page.reload()
            expect(page.locator("#order-status")).to_contain_text("Delivered")
            print("PASS: React ProductManager delivery actions update the customer's receipt and remove terminal actions")

            review_proof(page, staff, customer, manager, browser, url, order, [product, second], suffix, post)
            assert post(customer, "/api/cart/items", {"productId": product["id"], "quantity": 1}).status == 200
            page.goto(url + "/checkout")
            expect(page.locator("#checkout-form")).to_be_visible()

            def lose_response(route):
                if route.request.method == "POST":
                    result = route.fetch()
                    assert result.status == 201
                    fixture["orders"].append(result.json()["orderId"])
                    route.abort("failed")
                else:
                    route.continue_()

            page.route("**/api/customer/checkout", lose_response)
            fill("4242424242424242")
            page.locator("#purchase").click()
            expect(page.get_by_role("button", name="Check purchase status")).to_be_visible()
            saved = page.evaluate("Object.fromEntries(Object.entries(sessionStorage))")
            assert "4242424242424242" not in json.dumps(saved)
            assert "securityCode" not in json.dumps(saved)
            page.unroute("**/api/customer/checkout", lose_response)
            page.reload()
            expect(page).to_have_url(re.compile(r"/order-confirmation\?orderId="))
            expect(page.locator("#receipt")).to_be_visible()
            assert int(page.url.split("orderId=")[1]) == fixture["orders"][-1]
            assert len(checkout_posts) == 3
            print("PASS: a lost committed response recovers on reload with no duplicate POST and no persisted card input")
            page.goto(url + "/deliveries")
            expect(page.get_by_role("alert")).to_contain_text("ProductManager or SalesManager account is required")
            page.goto(url + "/order-confirmation?orderId=invalid")
            expect(page.get_by_role("alert")).to_contain_text("valid order ID")
            # SCRUM-148: the route accepts every positive safe integer (orders use long IDs). The API answers are controlled
            # responses for an ID above the signed 32-bit range, so no shared data changes; the browser only has to open it.
            large_id = 2147483648
            receipt = {
                "orderId": large_id, "cartId": None, "currency": "TRY", "status": "Processing", "paymentStatus": "Confirmed",
                "purchasedAt": "2026-11-20T10:00:00Z", "deliveredAt": None, "name": "Buyer", "taxId": "Tax",
                "address": "Address", "invoiceStatus": "Pending",
                "items": [{"productId": 1, "name": "Phone", "quantity": 1, "unitPrice": 90, "total": 90}], "total": 90,
            }
            large_requests = []

            def large_order(route):
                large_requests.append(route.request.url)
                route.fulfill(status=200, content_type="application/json", body=json.dumps(receipt))

            page.route(f"**/api/customer/orders/{large_id}", large_order)
            page.goto(url + f"/order-confirmation?orderId={large_id}")
            expect(page.locator("#order-heading")).to_have_text("Order details")
            expect(page.locator("#receipt")).to_be_visible()
            assert large_requests, "the large order ID must reach the owner-only API"
            page.unroute(f"**/api/customer/orders/{large_id}", large_order)
            for rejected in ("0", "-1", "1.5", "9007199254740992", "1e3"):
                page.goto(url + f"/order-confirmation?orderId={rejected}")
                expect(page.get_by_role("alert")).to_contain_text("valid order ID")
            print("PASS: order ID 2147483648 opens its receipt and zero, negative, fractional and unsafe IDs stay rejected")
            assert not errors, errors
            assert not dialogs, dialogs
            print("PASS: role isolation, invalid order IDs and literal snapshot rendering without browser exceptions")
        finally:
            if report:
                Path(report).write_text(json.dumps(fixture))
            browser.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:5200")
    parser.add_argument("--operator-assembly", required=True)
    parser.add_argument("--browser-executable")
    parser.add_argument("--report", help="optional local fixture IDs for cleanup; contains no credentials")
    parser.add_argument("--smtp-api-url", help="optional disposable Mailpit API for exact PDF attachment evidence")
    args = parser.parse_args()
    verify(args.url, args.operator_assembly, args.browser_executable, args.report, args.smtp_api_url)


if __name__ == "__main__":
    main()
