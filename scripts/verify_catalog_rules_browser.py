#!/usr/bin/env python3
"""Check catalog search, sorting, paging, counts and out-of-stock rules against controlled products (SCRUM-263).

The check adds its own category tree and six products through the product manager's API, with known prices, one word
that is only in descriptions, known sales and one product with no stock. It then compares the real API and the real
catalog screen with the order and counts worked out here by hand. Nothing is mocked. Never run it against the
demonstration database.
"""
import argparse
from datetime import datetime
import os
from pathlib import Path
import re
import secrets
import subprocess
import time
from urllib.parse import urlencode, urlparse
import uuid

from playwright.sync_api import expect, sync_playwright


def verify(url, assembly, executable=None):
    if urlparse(url).hostname not in ("localhost", "127.0.0.1"):
        raise ValueError("Catalog rules verification is restricted to a disposable local server.")
    url = url.rstrip("/")
    assembly = Path(assembly).resolve()
    if not assembly.is_file():
        raise ValueError("Supply the published OnlineStore.dll for the trusted role-assignment fixture.")
    suffix = uuid.uuid4().hex[:10]
    password = secrets.token_urlsafe(24)
    emails = {name: f"{name}-{suffix}@example.com" for name in ("buyer", "pm")}
    token_word = f"rules{suffix}"          # in every fixture name
    only_in_description = f"zqdesc{suffix}"  # in three descriptions and in no name
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, **({"executable_path": executable} if executable else {}))
        contexts = {name: browser.new_context(viewport={"width": 1280, "height": 900}) for name in emails}
        guest = browser.new_context(viewport={"width": 1280, "height": 900})

        def call(who, method, path, body=None):
            context = guest if who == "guest" else contexts[who]
            for attempt in range(2):
                token = context.request.get(url + "/api/auth/csrf").json()["token"]
                response = context.request.fetch(url + path, method=method, data=body if body is not None else {},
                                                 headers={"X-CSRF-TOKEN": token})
                if response.status != 429 or attempt:
                    return response
                time.sleep(61)

        def api(path):
            response = guest.request.get(url + path)
            assert response.ok, (path, response.status)
            return response.json()

        try:
            for who in emails:
                response = call(who, "POST", "/api/auth/register", {
                    "name": f"{who} Catalog", "email": emails[who], "taxId": "10000000146",
                    "homeAddress": "Catalog rules check address", "password": password})
                assert response.status == 201, f"Fixture registration failed for {who}."
            subprocess.run(["dotnet", str(assembly), "--set-role", emails["pm"], "ProductManager"], cwd=assembly.parent,
                           env=os.environ.copy(), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
            for who in emails:
                assert call(who, "POST", "/api/auth/login", {"email": emails[who], "password": password}).status == 200

            # Fixtures: parent A with child A1, and an empty category E.
            def category(name, parent=None):
                response = call("pm", "POST", "/api/product-management/categories",
                                {"name": name, "description": "Catalog rules fixture", "parentId": parent})
                assert response.status == 201, response.text()
                return response.json()["id"]

            cat_a = category(f"Rules {suffix} A")
            cat_a1 = category(f"Rules {suffix} A1", cat_a)
            cat_e = category(f"Rules {suffix} E")
            # name, category, price, stock, description has the word, units to buy
            table = [("Alpha", cat_a, 100, 20, True, 2), ("Bravo", cat_a, 300, 20, False, 3),
                     ("Charlie", cat_a, 200, 0, True, 0), ("Foxtrot", cat_a, 75, 1, False, 0),
                     ("Delta", cat_a1, 200, 20, True, 1), ("Echo", cat_a1, 50, 20, False, 0)]
            products = {}
            for number, (label, category_id, price, stock, has_word, _) in enumerate(table, 1):
                response = call("pm", "POST", "/api/product-management/products", {
                    "categoryId": category_id, "sku": f"RULES-{suffix}-{number}", "name": f"{token_word} {label}",
                    "model": f"RM-{number}", "serialNumber": f"RS-{suffix}-{number}",
                    "description": f"Controlled catalog fixture {number}" + (f" with {only_in_description}." if has_word else "."),
                    "price": price, "stockQuantity": stock, "warrantyStatus": "12 months",
                    "distributorName": "Rules Distributor", "distributorContact": "rules@example.com"})
                assert response.status == 201, response.text()
                products[label] = {**response.json(), "label": label, "category": category_id, "price": price,
                                   "units": table[number - 1][5], "word": has_word, "name": f"{token_word} {label}"}
            names = lambda labels: [products[label]["name"] for label in labels]

            # Out of stock is refused by the API at the cart and again at checkout, even for a product that was in the cart.
            charlie, foxtrot = products["Charlie"], products["Foxtrot"]
            assert call("buyer", "POST", "/api/cart/items", {"productId": charlie["id"], "quantity": 1}).status == 409
            assert call("buyer", "POST", "/api/cart/items", {"productId": foxtrot["id"], "quantity": 2}).status == 409, \
                "More than the stock must be refused."
            assert call("buyer", "POST", "/api/cart/items", {"productId": foxtrot["id"], "quantity": 1}).status == 200
            quote = api_as("buyer", contexts, url, "/api/customer/checkout")
            stock_change = call("pm", "PUT", f'/api/product-management/products/{foxtrot["id"]}/stock',
                                {"quantity": 0, "expectedQuantity": 1})
            assert stock_change.status == 200, stock_change.text()
            refused = call("buyer", "POST", "/api/customer/checkout", {
                "cartId": quote["cartId"], "idempotencyKey": str(uuid.uuid4()), "quoteToken": quote["quoteToken"],
                "payment": {"number": "4242424242424242", "expiryMonth": 12,
                            "expiryYear": datetime.now().year + 1, "securityCode": "123"}})
            assert refused.status in (400, 409), f"Checkout of a product that sold out must be refused, got {refused.status}."
            assert next(p for p in api(f"/api/products?search={token_word}") if p["id"] == foxtrot["id"])["stockQuantity"] == 0
            for item in api_as("buyer", contexts, url, "/api/cart")["items"]:
                call("buyer", "DELETE", f'/api/cart/items/{item["productId"]}')
            print("PASS: an out-of-stock product is refused at the cart and at checkout, also when it sold out after being added")

            # Sales for the popularity order: Bravo 3, Alpha 2, Delta 1. A cancelled order for Echo adds nothing.
            def buy(product, quantity):
                for item in api_as("buyer", contexts, url, "/api/cart")["items"]:
                    call("buyer", "DELETE", f'/api/cart/items/{item["productId"]}')
                assert call("buyer", "POST", "/api/cart/items", {"productId": product["id"], "quantity": quantity}).status == 200
                quote = api_as("buyer", contexts, url, "/api/customer/checkout")
                response = call("buyer", "POST", "/api/customer/checkout", {
                    "cartId": quote["cartId"], "idempotencyKey": str(uuid.uuid4()), "quoteToken": quote["quoteToken"],
                    "payment": {"number": "4242424242424242", "expiryMonth": 12,
                                "expiryYear": datetime.now().year + 1, "securityCode": "123"}})
                assert response.status == 201, response.text()
                return response.json()["orderId"]

            for product in products.values():
                if product["units"]:
                    buy(product, product["units"])
            cancelled = buy(products["Echo"], 2)
            assert call("buyer", "POST", f"/api/customer/orders/{cancelled}/cancel").status == 200

            everything = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot"]
            by_price_asc = ["Echo", "Foxtrot", "Alpha", "Charlie", "Delta", "Bravo"]  # Charlie before Delta: equal price, name order
            by_price_desc = ["Bravo", "Charlie", "Delta", "Alpha", "Foxtrot", "Echo"]
            by_popularity = ["Bravo", "Alpha", "Delta", "Charlie", "Echo", "Foxtrot"]  # 3, 2, 1, then 0 by name

            def found(query):
                return [p["name"] for p in api("/api/products?" + urlencode(query))]

            # 1. Search: name and description, any case; wildcard characters are plain text; out of stock stays listed.
            assert found({"search": token_word}) == names(everything)
            assert found({"search": token_word.upper()}) == names(everything), "Search must ignore case."
            assert found({"search": only_in_description}) == names(["Alpha", "Charlie", "Delta"]), "Description-only word."
            assert found({"search": f"{token_word} Charlie"}) == names(["Charlie"])
            assert found({"search": "%" + suffix}) == [] and found({"search": "_" * 3 + suffix}) == [], "% and _ are not wildcards."
            assert api("/api/products?" + urlencode({"search": "  "})) == api("/api/products"), "A blank search is no search."
            print("PASS: search finds names and description-only words in any case, treats % and _ as text, and lists the sold-out product")

            # 2. Order: price both ways with a tie broken by name, and popularity from real sales; cancelled orders add nothing.
            assert found({"search": token_word, "sort": "price", "order": "asc"}) == names(by_price_asc)
            assert found({"search": token_word, "sort": "price", "order": "desc"}) == names(by_price_desc)
            assert found({"search": token_word, "sort": "popularity"}) == names(by_popularity)
            assert found({"search": token_word, "sort": "popularity", "order": "asc"}) == names(
                ["Charlie", "Echo", "Foxtrot", "Delta", "Alpha", "Bravo"]), "Popularity ascending reverses the units, ties still by name."
            assert found({"search": token_word}) == names(everything), "The default order is by name."
            print("PASS: price ascending and descending (equal prices by name) and popularity (units sold, cancelled orders add nothing) match the hand-worked order")

            # 3. Category, filters and paging keep the same order and totals.
            assert found({"categoryId": cat_a, "sort": "price"}) == names(by_price_asc), "A parent category includes its child."
            assert found({"categoryId": cat_a1, "sort": "price"}) == names(["Echo", "Delta"])
            assert found({"categoryId": cat_e}) == [], "An empty category lists nothing."
            # "In stock only" is a screen filter on the response's inStock flag (the API has no such parameter).
            in_stock = [p["name"] for p in api("/api/products?" + urlencode({"categoryId": cat_a, "sort": "price"})) if p["inStock"]]
            assert in_stock == names(["Echo", "Alpha", "Delta", "Bravo"]), in_stock
            assert found({"categoryId": cat_a, "minPrice": 100, "maxPrice": 200, "sort": "price"}) == names(["Alpha", "Charlie", "Delta"])
            assert found({"categoryId": cat_a, "search": only_in_description, "sort": "price", "order": "desc"}) == names(["Charlie", "Delta", "Alpha"])
            pages = [api("/api/products?" + urlencode({"categoryId": cat_a, "sort": "popularity", "page": number, "pageSize": 4}))
                     for number in (1, 2, 3)]
            assert [page["totalCount"] for page in pages] == [6, 6, 6] and [page["totalPages"] for page in pages] == [2, 2, 2]
            assert [p["name"] for page in pages[:2] for p in page["items"]] == names(by_popularity), "Pages must join into one order."
            assert pages[2]["items"] == [], "A page past the end is empty."
            print("PASS: category (with its child), empty category, In stock only, price range, search and paging keep one order and the right totals")

            # 4. The screen: counts, sections, sort per section and the sold-out card, against the real answers.
            page = contexts["buyer"].new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            loaded = lambda: expect(page.locator("#catalog")).to_have_attribute("aria-busy", "false")
            section = lambda category_id: page.locator(f"#category-{category_id}")
            page.goto(url + "/products?" + urlencode({"search": token_word}))
            loaded()
            expect(page.locator("#catalog-status")).to_have_text("6 results")
            expect(section(cat_a).locator(".product-count")).to_have_text(" · Showing 3 of 4 products")
            expect(section(cat_a1).locator(".product-count")).to_have_text(" · 2 products")
            side = page.locator(".catalog-sidebar")
            expect(side.get_by_role("link", name=re.compile(rf"^Rules {suffix} A\s*6$"))).to_have_count(1)
            expect(side.get_by_role("link", name=re.compile(rf"^Rules {suffix} E"))).to_have_count(0)
            section(cat_a).locator(".category-section-toggle").click()
            expect(section(cat_a).locator(".product-count")).to_have_text(" · 4 products")
            for value, sort, order in (("price-asc", "price", "asc"), ("price-desc", "price", "desc"), ("popularity", "popularity", ""), ("name", "", "")):
                section(cat_a).get_by_label(f"Sort Rules {suffix} A", exact=True).select_option(value)
                query = {"categoryId": cat_a, "search": token_word, **({"sort": sort} if sort else {}), **({"order": order} if order else {})}
                expected = [p["name"] for p in api("/api/products?" + urlencode(query)) if p["categoryId"] == cat_a]
                expect(section(cat_a).locator(".product-card h3")).to_have_text(expected)
            card = section(cat_a).locator(".product-card").filter(has=page.get_by_role("heading", name=charlie["name"], exact=True))
            expect(card.get_by_role("button", name="Out of stock", exact=True)).to_be_disabled()
            page.goto(url + "/products?" + urlencode({"search": only_in_description}))
            loaded()
            expect(page.locator("#catalog-status")).to_have_text("3 results")
            expect(page.locator(".product-card h3")).to_have_text(names(["Alpha", "Charlie", "Delta"]))
            page.goto(url + "/products?" + urlencode({"search": token_word, "inStock": "1"}))
            loaded()
            expect(page.locator("#catalog-status")).to_have_text("4 results")
            expect(page.locator(".product-card").filter(has=page.get_by_role("heading", name=charlie["name"], exact=True))).to_have_count(0)
            page.goto(url + "/products?" + urlencode({"categoryId": cat_e}))
            loaded()
            expect(page.locator(".product-card")).to_have_count(0)
            expect(page.locator(".category-section")).to_have_count(0)
            expect(side.get_by_role("link", name=re.compile(rf"^Rules {suffix} E"))).to_have_count(1)  # a chosen empty category stays
            page.goto(url + f'/product?id={charlie["id"]}')
            expect(page.locator(".stock")).to_have_text("Out of stock")
            expect(page.get_by_role("button", name="Out of stock", exact=True)).to_be_disabled()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert not errors, errors
            print("PASS: the catalog screen shows the same totals, section counts, sidebar counts, per-section orders and the sold-out card")
        finally:
            browser.close()


def api_as(who, contexts, url, path):
    response = contexts[who].request.get(url + path)
    assert response.ok, (path, response.status)
    return response.json()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:5200")
    parser.add_argument("--operator-assembly", required=True)
    parser.add_argument("--browser-executable")
    args = parser.parse_args()
    verify(args.url, args.operator_assembly, args.browser_executable)


if __name__ == "__main__":
    main()
