#!/usr/bin/env python3
"""Check the nine required product fields from the ProductManager's form to the customer page (SCRUM-261).

Creates and edits one product of its own, reloads, and compares the saved form, the product API and the page a guest
sees. The product is taken off sale at the end, but its rows stay. Use a disposable database only.
"""
import argparse
import os
from pathlib import Path
import re
import secrets
import subprocess
import time
from urllib.parse import urlparse
import uuid

from playwright.sync_api import expect, sync_playwright

PRODUCTS = "/api/product-management/products"
FORM_LABELS = {
    "name": "Name", "model": "Model", "sku": "SKU", "serialNumber": "Serial number", "description": "Description",
    "price": "Price (TRY)", "stockQuantity": "Stock quantity", "warrantyStatus": "Warranty",
    "distributorName": "Distributor", "distributorContact": "Distributor contact"}
# What the form refuses: field, typed value, and the message under that field.
INVALID = [
    ("name", "   ", "Enter name (1 to 200 characters)."),
    ("serialNumber", "", "Enter serial number (1 to 100 characters)."),
    ("sku", "HAS SPACE", "The SKU cannot contain spaces."),
    ("price", "-1", "Use a price from 0 with at most 2 decimals."),
    ("price", "19.999", "Use a price from 0 with at most 2 decimals."),
    ("stockQuantity", "-1", "Use a whole number from 0 to 1000000."),
    ("stockQuantity", "2.5", "Use a whole number from 0 to 1000000."),
]


def verify(url, assembly, executable=None):
    if urlparse(url).hostname not in ("localhost", "127.0.0.1"):
        raise ValueError("Product field verification is restricted to a disposable local server.")
    url = url.rstrip("/")
    assembly = Path(assembly).resolve()
    if not assembly.is_file():
        raise ValueError("Supply the built or published OnlineStore.dll for the trusted role-assignment fixture.")
    suffix = uuid.uuid4().hex[:10]
    password = secrets.token_urlsafe(24)
    email = f"fields-pm-{suffix}@example.com"
    created = {
        "name": f"Field check phone {suffix}", "model": "FC-100", "sku": f"FIELDS-{suffix}",
        "serialNumber": f"SN-{suffix}-A", "description": "First description of the field check phone.",
        "price": "1999.90", "stockQuantity": "7", "warrantyStatus": "24 months",
        "distributorName": f"Field Distribution {suffix}", "distributorContact": "first@example.com"}
    edited = {
        "name": f"Field check phone {suffix} v2", "model": "FC-200", "sku": created["sku"],
        "serialNumber": f"SN-{suffix}-B", "description": "Second description of the field check phone.",
        "price": "2349.50", "warrantyStatus": "36 months",
        "distributorName": f"Edited Distribution {suffix}", "distributorContact": "second@example.com"}

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, **({"executable_path": executable} if executable else {}))
        manager = browser.new_context(viewport={"width": 1280, "height": 900})
        guest = browser.new_context(viewport={"width": 1280, "height": 900})
        errors, writes = [], []
        product_id = None

        def send(method, path, body=None):
            # The login and register limit is 10 a minute per address and other checks share it: wait once on 429.
            for attempt in range(2):
                token = manager.request.get(url + "/api/auth/csrf").json()["token"]
                response = manager.request.fetch(url + path, method=method, data=body, headers={"X-CSRF-TOKEN": token})
                if response.status != 429 or attempt:
                    return response
                time.sleep(61)

        def check_customer_page(page, values, stock, price_text):
            """All nine fields: the public API answer and what a guest sees after loading the page."""
            distributor = f"{values['distributorName']} · {values['distributorContact']}"
            detail = guest.request.get(f"{url}/api/products/{product_id}").json()
            expected = {"id": product_id, "name": values["name"], "model": values["model"],
                        "serialNumber": values["serialNumber"], "description": values["description"],
                        "stockQuantity": stock, "price": float(values["price"]),
                        "warrantyStatus": values["warrantyStatus"], "distributorInformation": distributor}
            assert {key: detail[key] for key in expected} == expected, detail
            page.goto(f"{url}/product?id={product_id}")
            expect(page.get_by_role("heading", level=1)).to_have_text(values["name"])
            expect(page.locator(".product-description")).to_have_text(values["description"])
            expect(page.locator(".product-info .price-current")).to_have_text(price_text)
            for row in [("Product ID", str(product_id)), ("Model", values["model"]),
                        ("Serial number", values["serialNumber"]), ("Warranty", values["warrantyStatus"]),
                        ("Distributor", distributor)]:
                spec = page.locator(".product-spec-row").filter(has=page.locator("dt", has_text=re.compile(f"^{row[0]}$")))
                expect(spec.locator("dd")).to_have_text(row[1])
            glance = page.locator(".product-glance-card")
            expect(glance.filter(has_text="Availability")).to_contain_text(f"{stock} in stock")
            expect(glance.filter(has_text="Warranty")).to_contain_text(values["warrantyStatus"])

        try:
            response = send("POST", "/api/auth/register", {"name": "Field check manager", "email": email,
                "taxId": "10000000146", "homeAddress": "Browser check address", "password": password})
            assert response.status == 201, f"Fixture registration failed: {response.status}"
            subprocess.run(["dotnet", str(assembly), "--set-role", email, "ProductManager"], cwd=assembly.parent,
                           env=os.environ.copy(), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
            response = send("POST", "/api/auth/login", {"email": email, "password": password})
            assert response.status == 200, f"Login failed: {response.status}"

            page = manager.new_page()
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("request", lambda request: writes.append(request.method)
                    if PRODUCTS in request.url and request.method != "GET" else None)
            form = page.locator("#catalog-product-form")

            def field(name):
                return form.get_by_label(FORM_LABELS[name], exact=True)

            def fill(values):
                for name, value in values.items():
                    field(name).fill(value)

            def open_form():
                """Loads the screen again, finds the product with the search and opens it in the form.
                The header has a "Search products" box too, so the placeholder picks this screen's own."""
                page.goto(url + "/manage/catalog")
                page.get_by_placeholder("Search name, model or SKU").fill(created["sku"])
                rows = page.get_by_role("button", name=re.compile(f"^Edit product .*{suffix}"))
                expect(rows).to_have_count(1)
                rows.click()

            # Required and invalid inputs: a message under the field, and nothing is sent.
            page.goto(url + "/manage/catalog")
            category = form.get_by_label("Category", exact=True)
            expect(category.locator("option", has_text="Smartphones")).to_have_count(1)
            form.get_by_role("button", name="Add product", exact=True).click()
            expect(form.locator('[aria-invalid="true"]')).to_have_count(len(FORM_LABELS) + 1)
            category.select_option(label=category.locator("option", has_text="Smartphones").inner_text())
            for name, value, message in INVALID:
                fill({**created, name: value})
                form.get_by_role("button", name="Add product", exact=True).click()
                expect(form.locator('[aria-invalid="true"]')).to_have_count(1)
                expect(field(name)).to_have_attribute("aria-invalid", "true")
                expect(form.locator(".ui-field-error")).to_have_text(message)
            assert not writes, "an invalid form was sent"
            print(f"PASS: the empty form and {len(INVALID)} invalid values show an error and send nothing")

            # The server refuses the same values when the form is bypassed.
            valid = {**created, "categoryId": int(category.input_value()), "price": 1999.9, "stockQuantity": 7}
            for name, value in [("serialNumber", " "), ("warrantyStatus", ""), ("distributorName", None), ("model", "x" * 101),
                                ("price", -1), ("price", 1.234), ("stockQuantity", -1)]:
                response = send("POST", PRODUCTS, {**valid, name: value})
                assert response.status == 400 and name in response.json()["errors"], (name, response.status)
            print("PASS: the API answers 400 and names the field")

            fill(created)
            form.get_by_role("button", name="Add product", exact=True).click()
            expect(page.get_by_role("status").filter(has_text=f"Product created: {created['name']}.")).to_have_count(1)
            listed, after = None, 0
            while listed is None and after is not None:
                answer = manager.request.get(f"{url}{PRODUCTS}?afterId={after}").json()
                listed, after = next((p for p in answer["products"] if p["sku"] == created["sku"]), None), answer["nextAfterId"]
            product_id = listed["id"]
            open_form()
            for name in edited:
                expect(field(name)).to_have_value("1999.9" if name == "price" else created[name])
            shop = guest.new_page()
            shop.on("pageerror", lambda error: errors.append(str(error)))
            check_customer_page(shop, created, 7, "₺1.999,90")
            print("PASS: the created product survives a reload and a guest sees all nine fields")

            # Edit: one refused value, then every field. Stock has its own screen, so the form has no stock field.
            expect(field("stockQuantity")).to_have_count(0)
            expect(form).to_contain_text("In stock: 7.")
            sent = len(writes)
            fill({"warrantyStatus": " "})
            form.get_by_role("button", name="Save product", exact=True).click()
            expect(field("warrantyStatus")).to_have_attribute("aria-invalid", "true")
            assert len(writes) == sent, "an invalid edit was sent"
            fill(edited)
            form.get_by_role("button", name="Save product", exact=True).click()
            expect(page.get_by_role("status").filter(has_text=f"Product saved: {edited['name']}.")).to_have_count(1)
            open_form()
            for name in edited:
                expect(field(name)).to_have_value("2349.5" if name == "price" else edited[name])
            check_customer_page(shop, edited, 7, "₺2.349,50")
            shop.set_viewport_size({"width": 375, "height": 800})
            assert shop.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth"), "sideways scroll at 375px"
            print("PASS: the edited values survive a reload and reach the guest; the stock count is unchanged")

            page.get_by_role("button", name=f"Take {edited['name']} off sale", exact=True).click()
            expect(page.get_by_role("status").filter(has_text="Taken off sale")).to_have_count(1)
            assert guest.request.get(f"{url}/api/products/{product_id}").status == 404
            product_id = None
            assert not errors, errors
            print("PASS: the product is off sale again; no browser exceptions")
        finally:
            if product_id is not None:
                send("DELETE", f"{PRODUCTS}/{product_id}")
            browser.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:5200")
    parser.add_argument("--operator-assembly", required=True)
    parser.add_argument("--browser-executable")
    parser.add_argument("--disposable-database", action="store_true", required=True,
                        help="confirm that the server uses a throwaway database: the check leaves an account and a product")
    args = parser.parse_args()
    verify(args.url, args.operator_assembly, args.browser_executable)


if __name__ == "__main__":
    main()
