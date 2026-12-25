#!/usr/bin/env python3
"""Check delivered-only ratings and moderated comments with real screens against a disposable local server (SCRUM-262).

Nothing is mocked. The check registers its own customers and staff, buys real seeded stock, and moves each order through
the product manager's delivery API. It then rates and comments on the product page, moderates on /manage/reviews, and
reads what a guest and another customer can see. Never run it against the demonstration database.
"""
import argparse
import os
from datetime import datetime
from pathlib import Path
import re
import secrets
import subprocess
import time
from urllib.parse import urlparse
import uuid

from playwright.sync_api import expect, sync_playwright

NOT_YET = "You can rate or comment after your purchase has been delivered."
PUBLIC_COMMENT_KEYS = {"id", "authorName", "body", "createdAt"}


def verify(url, assembly, executable=None):
    if urlparse(url).hostname not in ("localhost", "127.0.0.1"):
        raise ValueError("Reviews verification is restricted to a disposable local server.")
    url = url.rstrip("/")
    assembly = Path(assembly).resolve()
    if not assembly.is_file():
        raise ValueError("Supply the published OnlineStore.dll for the trusted role-assignment fixture.")
    suffix = uuid.uuid4().hex[:12]
    password = secrets.token_urlsafe(24)
    people = ("buyer", "second", "third", "outsider", "pm", "sales", "agent")
    emails = {name: f"{name}-{suffix}@example.com" for name in people}
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, **({"executable_path": executable} if executable else {}))
        contexts = {name: browser.new_context(viewport={"width": 1280, "height": 900}) for name in people}
        guest = browser.new_context(viewport={"width": 1280, "height": 900})

        def post(who, path, body=None):
            context = guest if who == "guest" else contexts[who]
            for attempt in range(2):
                token = context.request.get(url + "/api/auth/csrf").json()["token"]
                response = context.request.post(url + path, data=body if body is not None else {},
                                                headers={"X-CSRF-TOKEN": token})
                if response.status != 429 or attempt:
                    return response
                time.sleep(61)

        def get(who, path):
            return (guest if who == "guest" else contexts[who]).request.get(url + path)

        def public(product):
            response = get("guest", f"/api/products/{product['id']}/reviews")
            assert response.status == 200, response.status
            return response.json()

        def own(who, product):
            return get(who, f"/api/customer/products/{product['id']}/review")

        def popularity_order():
            return [p["id"] for p in get("guest", "/api/products?sort=popularity&order=desc").json()]

        def buy(who, product):
            for item in get(who, "/api/cart").json()["items"]:
                contexts[who].request.delete(url + f'/api/cart/items/{item["productId"]}',
                                             headers={"X-CSRF-TOKEN": get(who, "/api/auth/csrf").json()["token"]})
            assert post(who, "/api/cart/items", {"productId": product["id"], "quantity": 1}).status == 200
            quote = get(who, "/api/customer/checkout").json()
            response = post(who, "/api/customer/checkout", {
                "cartId": quote["cartId"], "idempotencyKey": str(uuid.uuid4()), "quoteToken": quote["quoteToken"],
                "payment": {"number": "4242424242424242", "expiryMonth": 12,
                            "expiryYear": datetime.now().year + 1, "securityCode": "123"}})
            assert response.status == 201, response.text()
            return response.json()["orderId"]

        def advance(order, status):
            after = 0
            while True:
                page = get("pm", f"/api/product-management/deliveries?afterId={after}").json()
                delivery = next((item for item in page["items"] if item["orderId"] == order), None)
                if delivery or not page.get("nextAfterId"):
                    break
                after = page["nextAfterId"]
            assert delivery, "The delivery of the order was not listed."
            response = post("pm", f'/api/product-management/deliveries/{delivery["id"]}/status',
                            {"status": status, "version": delivery["version"]})
            assert response.status == 200, response.text()

        def average_matches(data):
            total = sum(int(star) * count for star, count in data["ratingDistribution"].items())
            assert sum(data["ratingDistribution"].values()) == data["ratingCount"]
            assert data["ratingCount"] > 0 and abs(data["averageRating"] - total / data["ratingCount"]) < 0.01, data

        def pending_comment(body):
            after = 0
            while True:
                page = get("pm", f"/api/product-management/comments?status=Pending&afterId={after}").json()
                found = next((c for c in page["comments"] if c["body"] == body), None)
                if found or not page.get("nextAfterId"):
                    return found
                after = page["nextAfterId"]

        try:
            for who in people:
                response = post(who, "/api/auth/register", {
                    "name": f"{who} Reviews", "email": emails[who], "taxId": "10000000146",
                    "homeAddress": "Reviews check address", "password": password})
                assert response.status == 201, f"Fixture registration failed for {who}."
            for who, role in (("pm", "ProductManager"), ("sales", "SalesManager"), ("agent", "SupportAgent")):
                subprocess.run(["dotnet", str(assembly), "--set-role", emails[who], role], cwd=assembly.parent,
                               env=os.environ.copy(), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
            for who in people:
                assert post(who, "/api/auth/login", {"email": emails[who], "password": password}).status == 200

            product = next(p for p in get("guest", "/api/products").json() if p["stockQuantity"] >= 6 and p["price"] > 0)
            product_page = lambda: f"{url}/product?id={product['id']}#reviews"

            def visit(page):
                # Only the #reviews part is the same, so a plain goto would keep the old page; reload for fresh data.
                page.goto(product_page())
                page.reload()
            errors = []
            pages = {who: contexts[who].new_page() for who in ("buyer", "second", "outsider", "pm")}
            guest_page = guest.new_page()
            for page in (*pages.values(), guest_page):
                page.on("pageerror", lambda error: errors.append(str(error)))
            before = public(product)

            # 1. Nobody who has not received the product can rate or comment.
            assert own("guest", product).status == 401
            assert post("guest", f"/api/customer/products/{product['id']}/review", {"rating": 5}).status == 401
            reply = own("outsider", product)
            assert reply.status == 200 and not reply.json()["eligible"] and not reply.json()["canRate"] and not reply.json()["canComment"]
            assert post("outsider", f"/api/customer/products/{product['id']}/review", {"rating": 5}).status == 403
            assert post("outsider", f"/api/customer/products/{product['id']}/review", {"comment": "never bought it"}).status == 403
            visit(pages["outsider"])
            expect(pages["outsider"].locator(".review-note")).to_have_text(NOT_YET)
            expect(pages["outsider"].locator(".review-form")).to_have_count(0)
            visit(guest_page)
            expect(guest_page.get_by_role("link", name="Log in")).to_be_visible()
            expect(guest_page.locator(".review-form")).to_have_count(0)
            assert public(product)["ratingCount"] == before["ratingCount"], "A refused rating was counted."
            print("PASS: a guest and a customer who never bought the product cannot rate or comment, by API or on the page")

            # 2. A buyer cannot review while the order is Processing or InTransit; after delivery the form opens.
            order = buy("buyer", product)
            for status in (None, "InTransit"):
                if status:
                    advance(order, status)
                assert post("buyer", f"/api/customer/products/{product['id']}/review", {"rating": 5}).status == 403
                reply = own("buyer", product).json()
                assert not reply["eligible"] and not reply["canRate"] and not reply["canComment"]
                visit(pages["buyer"])
                expect(pages["buyer"].locator(".review-note")).to_have_text(NOT_YET)
                expect(pages["buyer"].locator(".review-form")).to_have_count(0)
            assert public(product)["ratingCount"] == before["ratingCount"]
            advance(order, "Delivered")
            reply = own("buyer", product).json()
            assert reply["eligible"] and reply["canRate"] and reply["canComment"], reply
            print("PASS: a buyer is refused while the order is Processing and InTransit, and is allowed once it is Delivered")

            # 3. A star rating is public at once, without moderation; the average and counts follow, popularity does not.
            order_of_products = popularity_order()
            visit(pages["buyer"])
            pages["buyer"].get_by_role("radio", name=re.compile(r"^4 stars")).check()
            pages["buyer"].get_by_role("button", name="Submit review", exact=True).click()
            expect(pages["buyer"].locator(".review-notice")).to_have_text("Your rating is now visible.")
            expect(pages["buyer"].locator(".own-rating")).to_contain_text("Your rating: 4 / 5")
            after = public(product)
            assert after["ratingCount"] == before["ratingCount"] + 1
            assert after["ratingDistribution"]["4"] == before["ratingDistribution"]["4"] + 1
            average_matches(after)
            assert popularity_order() == order_of_products, "A rating changed the popularity order."
            visit(guest_page)
            expect(guest_page.locator(".rating-summary-number")).to_have_text(guest_page.evaluate("v => v.toFixed(1)", after["averageRating"]))
            # The same rating sent again is a retry (200, nothing added); a different one is a conflict (409).
            retry = post("buyer", f"/api/customer/products/{product['id']}/review", {"rating": 4})
            assert retry.status == 200, retry.status
            assert post("buyer", f"/api/customer/products/{product['id']}/review", {"rating": 5}).status == 409
            assert public(product) == after, "A retry or a refused change altered the public ratings."
            print("PASS: a star rating is public at once with correct count, per-star counts and average; a retry adds nothing, a change is refused; popularity is untouched")

            # 4. The comment is private until approved: not for a guest, another customer or the staff roles.
            body = f"Reviews check {suffix} <b>not bold</b>"
            pages["buyer"].reload()
            expect(pages["buyer"].locator(".review-form")).to_be_visible()
            expect(pages["buyer"].get_by_role("radio")).to_have_count(0)  # the rating is taken, only the comment is offered
            pages["buyer"].get_by_label("Comment (optional)").fill(body)
            pages["buyer"].get_by_role("button", name="Submit review", exact=True).click()
            expect(pages["buyer"].locator(".own-comment")).to_contain_text("Waiting for approval")
            expect(pages["buyer"].locator(".own-comment")).to_contain_text(body)
            assert pages["buyer"].locator(".own-comment b").count() == 0
            assert all(c["body"] != body for c in public(product)["comments"])
            for who in ("outsider", "guest"):
                page = pages["outsider"] if who == "outsider" else guest_page
                visit(page)
                expect(page.locator(".review-comments")).not_to_contain_text(body)
            pending = pending_comment(body)
            assert pending and pending["status"] == "Pending"
            decision = f'/api/product-management/comments/{pending["id"]}/decision'
            assert get("guest", "/api/product-management/comments").status == 401
            for who in ("buyer", "outsider", "sales", "agent"):
                assert get(who, "/api/product-management/comments").status == 403, who
                assert post(who, decision, {"decision": "Approve"}).status == 403, who
            assert pending_comment(body)["status"] == "Pending", "A refused role changed the comment."
            for who in ("pm", "sales", "agent"):
                assert own(who, product).status == 403, f"{who} must not have a customer review record."
                assert post(who, f"/api/customer/products/{product['id']}/review", {"rating": 5}).status == 403
            print("PASS: a pending comment is invisible to a guest and other customers; guests, customers, SalesManager and SupportAgent cannot moderate or review")

            # 5. The product manager approves on the real screen; the public page shows exactly the approved text.
            pages["pm"].goto(url + "/manage/reviews")
            row = pages["pm"].locator(".admin-review").filter(has_text=body)
            expect(row).to_have_count(1)
            row.get_by_role("button", name="Approve review", exact=True).click()
            expect(row).to_have_count(0)
            visit(guest_page)
            expect(guest_page.locator(".review-comments")).to_contain_text(body)
            assert guest_page.locator(".review-comments b").count() == 0, "Comment text was rendered as markup."
            shown = [c for c in public(product)["comments"] if c["body"] == body]
            assert len(shown) == 1 and set(shown[0]) == PUBLIC_COMMENT_KEYS, shown
            assert emails["buyer"] not in str(public(product))
            assert post("pm", decision, {"decision": "Approve"}).status == 200, "Repeating the same decision is a retry."
            assert post("pm", decision, {"decision": "Reject"}).status == 409, "A decided comment cannot be reversed."
            assert any(c["body"] == body for c in public(product)["comments"])
            pages["buyer"].reload()
            expect(pages["buyer"].locator(".own-comment")).to_contain_text("Status: Approved")
            print("PASS: approving on /manage/reviews publishes exactly that text without markup; repeating is idempotent and reversing is refused")

            # 5b. A second customer: rating plus a comment that is rejected. The rating stays; the text never appears.
            second_order = buy("second", product)
            advance(second_order, "InTransit")
            advance(second_order, "Delivered")
            rejected = f"Reviews check {suffix} rejected text"
            count_before = public(product)["ratingCount"]
            visit(pages["second"])
            pages["second"].get_by_role("radio", name=re.compile(r"^2 stars")).check()
            pages["second"].get_by_label("Comment (optional)").fill(rejected)
            pages["second"].get_by_role("button", name="Submit review", exact=True).click()
            expect(pages["second"].locator(".own-comment")).to_contain_text("Waiting for approval")
            assert public(product)["ratingCount"] == count_before + 1, "The rating must be public before the comment is decided."
            mine = own("buyer", product).json()
            assert mine["rating"] == 4 and mine["comment"]["body"] == body, "One customer saw another customer's review record."
            pages["pm"].goto(url + "/manage/reviews")
            row = pages["pm"].locator(".admin-review").filter(has_text=rejected)
            expect(row).to_have_count(1)
            row.get_by_role("button", name="Reject review", exact=True).click()
            expect(row).to_have_count(0)
            for page in (guest_page, pages["buyer"]):
                visit(page)
                expect(page.locator(".review-comments")).not_to_contain_text(rejected)
            assert all(c["body"] != rejected for c in public(product)["comments"])
            pages["second"].reload()
            expect(pages["second"].locator(".own-comment")).to_contain_text("Status: Rejected")
            assert public(product)["ratingCount"] == count_before + 1, "Rejecting the comment removed the rating."
            average_matches(public(product))
            assert post("second", f"/api/customer/products/{product['id']}/review", {"comment": "another try"}).status == 409
            print("PASS: a rejected comment never appears, its author's rating stays, and a second comment is refused")

            # 5c. Two decisions at the same moment on one comment: one wins, the other is refused, the page follows the winner.
            third_order = buy("third", product)
            advance(third_order, "InTransit")
            advance(third_order, "Delivered")
            raced = f"Reviews check {suffix} race"
            assert post("third", f"/api/customer/products/{product['id']}/review", {"rating": 3, "comment": raced}).status == 201
            target = pending_comment(raced)
            pages["pm"].goto(url + "/manage/reviews")
            token = get("pm", "/api/auth/csrf").json()["token"]
            statuses = pages["pm"].evaluate("""async ([path, token]) => {
                const send = decision => fetch(path, {method: 'POST', credentials: 'same-origin',
                    headers: {'Content-Type': 'application/json', 'X-CSRF-TOKEN': token}, body: JSON.stringify({decision})});
                return (await Promise.all([send('Approve'), send('Reject')])).map(r => r.status);
            }""", [f'/api/product-management/comments/{target["id"]}/decision', token])
            assert sorted(statuses) == [200, 409], statuses
            winner = "Approved" if statuses[0] == 200 else "Rejected"
            final = next(c for status in ("Approved", "Rejected")
                         for c in get("pm", f"/api/product-management/comments?status={status}").json()["comments"] if c["id"] == target["id"])
            assert final["status"] == winner, (final["status"], winner)
            assert any(c["body"] == raced for c in public(product)["comments"]) == (winner == "Approved")
            print(f"PASS: two simultaneous decisions on one comment give one 200 and one 409, and the public page matches the winner ({winner})")

            final_public = public(product)
            average_matches(final_public)
            assert final_public["ratingCount"] == before["ratingCount"] + 3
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
