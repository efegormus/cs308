#!/usr/bin/env python3
"""Focused SCRUM-54 verification, updated for the SCRUM-165 All products page (sidebar and category sections):
real API/MySQL first, then controlled UI failure cases."""
import argparse
import math
import re
from urllib.parse import parse_qs, urlencode, urlparse

PRODUCTS_API = re.compile(r".*/api/products(?:\?.*)?$")


def is_products_api_url(url):
    return urlparse(url).path == "/api/products"


def assert_page_response(body, all_products, page_number, page_size):
    assert isinstance(body, dict), "Paginated products response must be an object."
    assert set(body) == {"items", "totalCount", "page", "pageSize", "totalPages"}
    assert isinstance(body["items"], list)
    assert body["totalCount"] == len(all_products)
    assert body["page"] == page_number
    assert body["pageSize"] == page_size
    assert body["totalPages"] == math.ceil(len(all_products) / page_size)
    expected = all_products[(page_number - 1) * page_size:page_number * page_size]
    assert [item["id"] for item in body["items"]] == [item["id"] for item in expected]


def mock_products_response(products_body, url):
    query = parse_qs(urlparse(url).query)
    if not isinstance(products_body, list):
        return products_body if "page" not in query and "pageSize" not in query else {
            "items": products_body, "totalCount": 0, "page": int(query.get("page", ["1"])[0]),
            "pageSize": int(query.get("pageSize", ["24"])[0]), "totalPages": 0
        }

    products = list(products_body)
    if "categoryId" in query:
        products = [item for item in products if item.get("categoryId") == int(query["categoryId"][0])]
    if "brandId" in query:
        products = [item for item in products if item.get("brandId") == int(query["brandId"][0])]
    if "minPrice" in query:
        products = [item for item in products if item.get("price", 0) >= float(query["minPrice"][0])]
    if "maxPrice" in query:
        products = [item for item in products if item.get("price", 0) <= float(query["maxPrice"][0])]
    if "search" in query:
        term = query["search"][0].casefold()
        products = [item for item in products if term in (item.get("name", "") + " " + item.get("description", "")).casefold()]

    sort = query.get("sort", [""])[0]
    order = query.get("order", [""])[0]
    if sort == "price":
        products.sort(key=lambda item: (item.get("name", "").casefold(), item["id"]))
        products.sort(key=lambda item: item.get("price", 0), reverse=order == "desc")
    elif sort == "popularity":
        products.sort(key=lambda item: (item.get("name", "").casefold(), item["id"]))
        products.sort(key=lambda item: item.get("popularity", 0), reverse=order != "asc")
    else:
        products.sort(key=lambda item: (item.get("name", "").casefold(), item["id"]))

    if "page" not in query and "pageSize" not in query:
        return products
    page_number = int(query.get("page", ["1"])[0])
    page_size = int(query.get("pageSize", ["24"])[0])
    return {
        "items": products[(page_number - 1) * page_size:page_number * page_size],
        "totalCount": len(products),
        "page": page_number,
        "pageSize": page_size,
        "totalPages": math.ceil(len(products) / page_size)
    }


def category_order(categories):
    """Category ids depth first (a top-level category, then everything below it), as lib/catalog-sections.js orders
    the sections. A category whose parent is missing counts as top-level."""
    ids = {category["id"] for category in categories}
    children = {category["id"]: [] for category in categories}
    roots = []
    for category in categories:
        parent = category.get("parentId")
        if parent in ids and parent != category["id"]:
            children[parent].append(category["id"])
        else:
            roots.append(category["id"])
    ordered = []

    def visit(category_id):
        ordered.append(category_id)
        for child in children[category_id]:
            visit(child)

    for root in roots:
        visit(root)
    return ordered, children


def subtree(children, category_id):
    found = [category_id]
    for child in children.get(category_id, []):
        found.extend(subtree(children, child))
    return found


def format_price(value):
    """A price as the page writes it into the URL (JavaScript's String(Number(text))): 1100.0 -> "1100"."""
    number = float(value)
    return str(int(number)) if number.is_integer() else repr(number)


def products_label(count):
    return f'{count} {"product" if count == 1 else "products"}'


def status_text(product_count, section_count):
    return f'{products_label(product_count)} in {section_count} {"section" if section_count == 1 else "sections"}'


def product_page_proof(browser, base_url, product, expect):
    """SCRUM-185: the product page as a guest. The detail and reviews are the real API's, except that the product gets
    four pictures and a stock of 2 (route), so the gallery and the quantity limits are always there to check."""
    context = browser.new_context(viewport={"width": 1440, "height": 1000})
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    detail_url = re.compile(rf".*/api/products/{product['id']}$")
    pictures = []

    def detail(route):
        response = route.fetch()
        data = response.json()
        cover = data.get("imageUrl") or "/assets/catalog/phones.svg"
        pictures[:] = [cover, cover + "?picture=2", cover + "?picture=3", cover + "?picture=4"]
        data["images"] = [{"url": url, "altText": None} for url in pictures]
        data["stockQuantity"] = 2
        route.fulfill(response=response, json=data)

    page.route(detail_url, detail)
    try:
        page.goto(base_url + f'/product?id={product["id"]}')
        expect(page.locator(".product-detail h1")).to_have_text(product["name"])
        # Gallery: SCRUM-197's thumbnails in one row of four; a thumbnail shows its picture and is pressed.
        thumbs = page.locator(".product-thumb")
        expect(thumbs).to_have_count(4)
        assert len(set(thumbs.evaluate_all("els => els.map(e => Math.round(e.getBoundingClientRect().top))"))) == 1
        thumbs.nth(2).click()
        expect(thumbs.nth(2)).to_have_attribute("aria-pressed", "true")
        expect(page.locator(".product-image")).to_have_attribute("src", re.compile(r"picture=3$"))
        named = page.evaluate("""[...document.body.querySelectorAll('*')]
            .map(e => getComputedStyle(e).viewTransitionName).filter(name => name !== 'none')""")
        assert named == [f'product-image-{product["id"]}'], named
        assert page.locator(".product-gallery").evaluate("e => getComputedStyle(e).position") == "sticky"
        expect(page.locator(".product-glance-label")).to_have_text(["Model", "Warranty", "Availability", "Brand"])
        expect(page.locator(".product-specs")).to_contain_text("Product ID")
        # Quantity pill: − off at 1, + off at the stock (2); the number box still takes typing (SCRUM-163).
        minus = page.get_by_role("button", name="Decrease quantity", exact=True)
        plus = page.get_by_role("button", name="Increase quantity", exact=True)
        quantity = page.get_by_role("spinbutton", name="Quantity", exact=True)
        expect(minus).to_be_disabled()
        plus.click()
        expect(quantity).to_have_value("2")
        expect(plus).to_be_disabled()
        expect(minus).to_be_enabled()
        minus.click()
        expect(quantity).to_have_value("1")
        # The guest's heart: a note with the login link, gone from the page after about 3.6 s.
        page.get_by_role("button", name="Save to wishlist", exact=True).click()
        note = page.locator(".wishlist-login")
        expect(note).to_have_text("Log in with a customer account to use a wishlist.")
        expect(note).to_have_attribute("role", "status")
        expect(note.get_by_role("link")).to_have_attribute("href", re.compile(r"^/login\?returnUrl="))
        page.mouse.move(1, 1)
        expect(note).to_have_count(0, timeout=6000)
        # Reviews: the summary card with five bars (or the empty card) and the review rule.
        reviews = page.request.get(base_url + f'/api/products/{product["id"]}/reviews').json()
        if reviews["ratingCount"]:
            expect(page.locator(".rating-bar")).to_have_count(5)
            expect(page.locator(".rating-summary-count")).to_contain_text(str(reviews["ratingCount"]))
        else:
            expect(page.locator(".rating-summary.is-empty")).to_be_visible()
        expect(page.locator(".reviews-rule")).to_be_visible()
        # Add to cart (a guest cart): a 48px copy of the picture flies to the cart icon, whose bubble bumps on landing.
        cart_badge = page.locator(".site-header .site-cart-count")
        page.get_by_role("button", name="Add to cart", exact=True).click()
        expect(page.locator(".fly-copy img")).to_have_count(1)
        expect(page.locator(".add-to-cart-ok")).to_be_visible()
        expect(cart_badge).to_have_class(re.compile(r"\bis-bumping\b"))
        expect(page.locator(".fly-copy")).to_have_count(0)
        # A refused add stops the flight and shows the error; the bubble does not bump.
        page.reload()
        page.route("**/api/cart/items", lambda route: route.fulfill(status=409, json={}))
        page.get_by_role("button", name="Add to cart", exact=True).click()
        expect(page.locator(".add-to-cart-error")).to_be_visible()
        expect(page.locator(".fly-copy")).to_have_count(0)
        expect(cart_badge).not_to_have_class(re.compile(r"\bis-bumping\b"))
        page.unroute("**/api/cart/items")
        # Reduced motion: no flight, no growing bars, and the note still leaves after its time.
        page.emulate_media(reduced_motion="reduce")
        page.reload()
        page.get_by_role("button", name="Add to cart", exact=True).click()
        expect(page.locator(".add-to-cart-ok")).to_be_visible()
        assert page.locator(".fly-copy").count() == 0
        if reviews["ratingCount"]:
            assert page.locator(".rating-bar-fill").first.evaluate("e => getComputedStyle(e).animationName") == "none"
        page.get_by_role("button", name="Save to wishlist", exact=True).click()
        expect(page.locator(".wishlist-login")).to_be_visible()
        expect(page.locator(".wishlist-login")).to_have_count(0, timeout=6000)
        page.emulate_media(reduced_motion="no-preference")
        # Phones: one column, the gallery scrolls with the page, nothing scrolls sideways.
        page.set_viewport_size({"width": 375, "height": 800})
        assert page.locator(".product-gallery").evaluate("e => getComputedStyle(e).position") == "static"
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors, errors
    finally:
        context.close()
    print("PASS: product page: 4-picture gallery, one view-transition name, quantity pill limits, guest wishlist note, "
          "rating summary, cart flight and bump (none on failure or with reduced motion), phone layout")


# SCRUM-184: records every view transition: which elements carry a product-image name at that moment, whether
# html.product-transition is set, and whether the browser ran it ("ok") or skipped it (the error's name).
TRANSITION_SPY = """
window.__transitions = [];
const start = Document.prototype.startViewTransition;
if (start) Document.prototype.startViewTransition = function (update) {
  const named = [...document.querySelectorAll('*')].filter(node => getComputedStyle(node).viewTransitionName.startsWith('product-image-'));
  const record = {
    names: named.map(node => getComputedStyle(node).viewTransitionName),
    sections: named.map(node => node.closest('section')?.getAttribute('aria-labelledby') ?? node.closest('section')?.id ?? ''),
    classed: document.documentElement.classList.contains('product-transition'), ready: 'pending'
  };
  window.__transitions.push(record);
  const transition = start.call(this, update);
  transition.ready.then(() => { record.ready = 'ok'; }, error => { record.ready = error.name; });
  return transition;
};
"""


def card_proof(browser, base_url, expect):
    """SCRUM-184: the product card as a guest. The heart on the picture shows the login note and asks nothing; Add to
    cart flies the picture to the cart; a plain click on a card's title moves to the product page with a view
    transition in which only the clicked card's picture carries the name, the page opens at the top and its items rise
    in; reduced motion and a page opened from its URL get none of it."""
    context = browser.new_context(viewport={"width": 1440, "height": 1000})
    context.add_init_script(TRANSITION_SPY)
    page = context.new_page()
    errors, wishlist_gets = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("request", lambda request: wishlist_gets.append(request.url) if "/api/customer/wishlist" in request.url else None)
    named_now = """[...document.querySelectorAll('*')].map(node => getComputedStyle(node).viewTransitionName)
        .filter(name => name.startsWith('product-image-'))"""
    try:
        page.goto(base_url + "/products")
        card = page.locator(".product-card").first
        expect(card).to_be_visible()
        page.wait_for_load_state("networkidle")  # the pictures, so the card's height is final
        name = card.locator("h3").inner_text()
        heart = card.get_by_role("button", name=f"Save {name} to wishlist", exact=True)
        expect(heart).to_have_attribute("aria-pressed", "false")
        media = card.locator(".product-media").bounding_box()
        box = heart.bounding_box()
        assert round(box["width"]) == 44 and round(box["height"]) == 44, box
        assert abs(box["x"] + box["width"] - (media["x"] + media["width"])) <= 8, (box, media)
        assert box["y"] - media["y"] <= 8, (box, media)
        assert page.evaluate(named_now) == [], "no card carries the name before a click"
        # The guest's heart: the note in the card, gone after about 3.6 s; the card keeps its height.
        height = card.bounding_box()["height"]
        heart.click()
        note = card.locator(".card-heart-note")
        expect(note).to_have_text("Log in with a customer account to use a wishlist.")
        expect(note).to_have_attribute("role", "status")
        expect(note.get_by_role("link")).to_have_attribute("href", re.compile(r"^/login\?returnUrl="))
        inner, outer = note.bounding_box(), card.bounding_box()
        assert outer["x"] <= inner["x"] and inner["x"] + inner["width"] <= outer["x"] + outer["width"], (inner, outer)
        assert note.evaluate("node => getComputedStyle(node).position") == "absolute"
        assert abs(card.bounding_box()["height"] - height) < 0.5, (card.bounding_box(), height)
        page.mouse.move(1, 1)
        expect(note).to_have_count(0, timeout=6000)
        stars = page.locator(".product-card .review-stars").first
        if stars.count():
            star = stars.evaluate("node => { const probe = document.createElement('span'); probe.style.color = 'var(--star)'; node.after(probe); const color = getComputedStyle(probe).color; probe.remove(); return [getComputedStyle(node).color, color]; }")
            assert star[0] == star[1], star
        # Add to cart on the card: the picture flies to the cart and the bubble bumps on landing.
        stocked = page.locator(".product-card").filter(has=page.get_by_role("button", name="Add to cart", exact=True)).first
        stocked.get_by_role("button", name="Add to cart", exact=True).click()
        expect(page.locator(".fly-copy img, .fly-copy .image-placeholder")).to_have_count(1)
        expect(page.locator(".site-header .site-cart-count")).to_have_class(re.compile(r"\bis-bumping\b"))
        expect(page.locator(".fly-copy")).to_have_count(0)
        assert wishlist_gets == [], "a guest asks for no wishlist"
        print("PASS: card heart: 44px on the picture's top right, guest note inside the card for about 3.6 s, no "
              "wishlist request, gold card stars, Add to cart flies to the cart")

        # Home page: a Deals card, then a Popular card. Only the clicked card carries the name, and only at the click.
        for section in ("home-deals-title", "home-popular-title"):
            page.goto(base_url + "/")
            cards = page.locator(f'section[aria-labelledby="{section}"] .product-card')
            expect(cards.first).to_be_visible()
            assert page.evaluate(named_now) == []
            link = cards.first.locator("h3 a")
            product_id = re.search(r"id=(\d+)", link.get_attribute("href")).group(1)
            link.click()
            expect(page).to_have_url(re.compile(rf"/product\?id={product_id}$"))
            expect(page.locator(".product-detail h1")).to_be_visible()
            page.wait_for_function("() => window.__transitions.at(-1).ready !== 'pending'")
            record = page.evaluate("window.__transitions.at(-1)")
            assert record == {"names": [f"product-image-{product_id}"], "sections": [section], "classed": True, "ready": "ok"}, record
            assert page.locator(".product-detail h1").evaluate("node => getComputedStyle(node).animationName") == "product-rise"
            page.wait_for_function("() => !document.documentElement.classList.contains('product-transition')", timeout=3000)
            assert page.evaluate(named_now) == [f"product-image-{product_id}"]
        # Scrolled down a long list: the product page still opens at the top, with its picture in view.
        page.goto(base_url + "/products")
        expect(page.locator(".product-card").first).to_be_visible()
        page.wait_for_load_state("networkidle")
        far = page.locator(".product-card h3 a").last
        far.evaluate("node => node.scrollIntoView({ block: 'center' })")
        assert page.evaluate("scrollY") > 500
        far.click()
        expect(page).to_have_url(re.compile(r"/product\?id=\d+$"))
        page.wait_for_function("() => window.__transitions.at(-1).ready !== 'pending'")
        assert page.evaluate("window.__transitions.at(-1).ready") == "ok"
        assert page.evaluate("scrollY") == 0
        frame = page.locator(".product-image-frame").bounding_box()
        assert 0 <= frame["y"] < 1000, frame
        print("PASS: card to product page: a view transition from Deals and from Popular with the name on the clicked "
              "card alone, items rising after it, the class removed, and the page at the top after a long scroll")

        # Reduced motion: no transition, no class, no name, no rise. A page opened from its URL: no rise either.
        page.emulate_media(reduced_motion="reduce")
        page.goto(base_url + "/products")
        link = page.locator(".product-card h3 a").first
        link.click()
        expect(page).to_have_url(re.compile(r"/product\?id=\d+$"))
        expect(page.locator(".product-detail h1")).to_be_visible()
        assert page.evaluate("window.__transitions.length") == 0
        assert not page.evaluate("document.documentElement.classList.contains('product-transition')")
        assert page.locator(".product-detail h1").evaluate("node => getComputedStyle(node).animationName") == "none"
        page.emulate_media(reduced_motion="no-preference")
        page.reload()
        expect(page.locator(".product-detail h1")).to_be_visible()
        assert page.locator(".product-detail h1").evaluate("node => getComputedStyle(node).animationName") == "none"
        assert not errors, errors
    finally:
        context.close()
    print("PASS: reduced motion moves without a transition; a product page opened from its URL shows at once")


def verify(base_url, executable=None, expect_seeded=False):
    from playwright.sync_api import expect, sync_playwright

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, **({"executable_path": executable} if executable else {}))
        page = browser.new_page(viewport={"width": 1440, "height": 1000})
        errors = []
        dialogs = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("dialog", lambda dialog: (dialogs.append(dialog.message), dialog.dismiss()))

        def api(path):
            response = page.request.get(base_url + path)
            assert response.ok, path
            return response.json()

        def loaded():
            expect(page.locator("#catalog")).to_have_attribute("aria-busy", "false")

        # The check box by role: get_by_label("In stock only") also matches the chip's aria-label "Remove filter: In
        # stock only" while that chip is still on screen (a strict mode error on a slower machine, as in CI).
        in_stock_box = page.get_by_role("checkbox", name="In stock only", exact=True)

        def section(category_id):
            return page.locator(f"#category-{category_id}")

        def card_names(category_id):
            return section(category_id).locator(".product-card h3").all_text_contents()

        # No request interception in this section: these responses come from the actual backend/database.
        categories, products = api("/api/categories"), api("/api/products")
        assert isinstance(products, list), "Legacy GET /api/products must remain a JSON array."
        page_size = 24
        first_page = api(f"/api/products?page=1&pageSize={page_size}")
        assert_page_response(first_page, products, 1, page_size)
        assert_page_response(api("/api/products?page=1&pageSize=100"), products, 1, 100)
        if expect_seeded:
            assert len(categories) >= 20 and len(products) >= 55
        by_id = {category["id"]: category for category in categories}
        ordered, children = category_order(categories)
        own = {category_id: [p for p in products if p["categoryId"] == category_id] for category_id in ordered}
        with_products = [category_id for category_id in ordered if own[category_id]]

        # The home page's Tablets category card (SCRUM-143) opens the page filtered to Tablets and its subcategories
        # (SCRUM-165: the page loads every match in pages of 100 and groups them itself).
        page.goto(base_url)
        tablets = next((category for category in categories if category["name"] == "Tablets"), None)
        if tablets:
            link = page.locator(f'a.home-category-card[href="/products?categoryId={tablets["id"]}"]')
            expect(link).to_have_count(1)
            expect(link.locator(".home-category-name")).to_have_text("Tablets")
            with page.expect_response(
                lambda response: is_products_api_url(response.url)
                and parse_qs(urlparse(response.url).query).get("pageSize") == ["100"]
                and "categoryId" not in parse_qs(urlparse(response.url).query)
            ) as response:
                link.click()
            assert response.value.ok
            loaded()
            expect(page.locator("h1")).to_have_text("Tablets")
            scope = subtree(children, tablets["id"])
            shown = [category_id for category_id in ordered if category_id in scope and own[category_id]]
            expect(page.locator(".category-section")).to_have_count(len(shown))
            expect(page.locator("#catalog-status")).to_have_text(
                status_text(sum(len(own[category_id]) for category_id in shown), len(shown)))
            print("PASS: the home page's category card opens /products filtered to the category and its subcategories")

        # All products: one section per category that has products of its own, in tree order, three cards each first.
        page.goto(base_url + "/products")
        loaded()
        expect(page.locator("h1")).to_have_text("All products")
        expect(page.locator(".catalog-breadcrumb")).to_have_text(re.compile(r"Home\s*/?\s*All products"))
        expect(page.locator("#catalog-status")).to_have_text(status_text(len(products), len(with_products)))
        expect(page.locator(".category-section")).to_have_count(len(with_products))
        assert page.locator(".category-section").evaluate_all("nodes => nodes.map(node => node.id)") == [
            f"category-{category_id}" for category_id in with_products]
        for category_id in with_products:
            expected = own[category_id]
            expect(section(category_id).locator(".product-count")).to_have_text(
                f" · Showing 3 of {products_label(len(expected))}" if len(expected) > 3 else f" · {products_label(len(expected))}")
            assert card_names(category_id) == [p["name"] for p in expected[:3]], by_id[category_id]["name"]
            toggle = section(category_id).locator(".category-section-toggle")
            if len(expected) > 3:
                expect(toggle).to_have_text(f"View all {len(expected)}")
            else:
                expect(toggle).to_have_count(0)
        for category_id in ordered:
            row = page.locator(".catalog-sidebar").get_by_role("link", name=re.compile("^" + re.escape(by_id[category_id]["name"]) + r"\s*\d+$"))
            if by_id[category_id].get("parentId") in by_id:
                expect(row).to_have_count(0)  # Subcategories show only under the chosen category.
            else:
                count = sum(len(own[c]) for c in subtree(children, category_id))
                if count == 0:
                    expect(row).to_have_count(0)
                else:
                    expect(row.locator(".catalog-category-count")).to_have_text(str(count))
        for product in products:
            if product["stockQuantity"] == 0 and product in own[product["categoryId"]][:3]:
                card = page.locator(".product-card").filter(has=page.get_by_role("heading", name=product["name"], exact=True))
                expect(card.locator(".stock")).to_have_text("Out of stock")
                expect(card.get_by_role("button", name="Out of stock", exact=True)).to_be_disabled()
        print(f"PASS: {len(products)} products in {len(with_products)} sections, tree order, 3 cards first, sidebar counts, out-of-stock cards")

        # View all and per-section sorting against the API's own orders.
        big = next((category_id for category_id in with_products if len(own[category_id]) > 3), None)
        if big:
            expected = own[big]
            toggle = section(big).locator(".category-section-toggle")
            toggle.click()
            expect(toggle).to_have_text("Show less")
            expect(toggle).to_have_attribute("aria-expanded", "true")
            expect(section(big).locator(".product-card")).to_have_count(len(expected))
            other = next(category_id for category_id in with_products if category_id != big)
            for value, sort, order in [("price-asc", "price", "asc"), ("price-desc", "price", "desc"),
                                       ("popularity", "popularity", ""), ("name", "", "")]:
                section(big).get_by_label(f'Sort {by_id[big]["name"]}', exact=True).select_option(value)
                query = f"categoryId={big}" + (f"&sort={sort}" if sort else "") + (f"&order={order}" if order else "")
                api_order = [p["name"] for p in api(f"/api/products?{query}") if p["categoryId"] == big]
                expect(section(big).locator(".product-card h3")).to_have_text(api_order)
                # Sorting one section leaves every other section in name order.
                assert card_names(other) == [p["name"] for p in own[other][:3]]
            toggle.click()
            expect(toggle).to_have_text(f"View all {len(expected)}")
            expect(section(big).locator(".product-card")).to_have_count(3)
            print("PASS: View all / Show less, and each section sorts on its own in the API's name, price and popularity order")

        # Choosing a category in the sidebar: that category and its subcategories only, heading, breadcrumb and chip.
        parent = next((category_id for category_id in with_products
                       if children[category_id] and any(own[c] for c in children[category_id])), None)
        if parent:
            name = by_id[parent]["name"]
            page.locator(".catalog-sidebar").get_by_role("link", name=re.compile("^" + re.escape(name) + r"\s*\d+$")).click()
            loaded()
            expect(page).to_have_url(re.compile(r"[?&]categoryId=" + str(parent) + r"(&|$)"))
            expect(page.locator("h1")).to_have_text(name)
            expect(page.locator(".catalog-breadcrumb")).to_contain_text(name)
            expect(page.locator(".catalog-breadcrumb").get_by_role("link", name="All products")).to_have_attribute("href", "/products")
            scope = [category_id for category_id in subtree(children, parent) if own[category_id]]
            expect(page.locator(".category-section")).to_have_count(len(scope))
            child = next(c for c in children[parent] if own[c])
            child_link = page.locator(".catalog-sidebar").get_by_role("link", name=re.compile("^" + re.escape(by_id[child]["name"]) + r"\s*\d+$"))
            expect(child_link).to_have_class(re.compile("is-sub"))
            expect(page.get_by_role("button", name=f"Remove filter: {name}")).to_be_visible()
            page.reload()
            loaded()
            expect(page.locator(".category-section")).to_have_count(len(scope))
            child_link.click()
            loaded()
            expect(page.locator("h1")).to_have_text(by_id[child]["name"])
            expect(page.locator(".category-section")).to_have_count(1)
            expect(page.locator(".catalog-breadcrumb").get_by_role("link", name=name)).to_have_attribute("href", f"/products?categoryId={parent}")
            page.get_by_role("button", name=f'Remove filter: {by_id[child]["name"]}').click()
            loaded()
            expect(page.locator("h1")).to_have_text("All products")
            print("PASS: a sidebar category shows itself and its subcategories, with heading, breadcrumb, chip and refresh")

            # The header's Categories panel filters the same page (it used to scroll to #category-<id>).
            page.locator("#category-button").click()
            page.locator(".category-panel-item", has_text=name).click()
            loaded()
            expect(page).to_have_url(re.compile(r"/products\?categoryId=" + str(parent) + "$"))
            expect(page.locator("h1")).to_have_text(name)
            page.locator("#category-button").click()
            expect(page.locator(".category-panel-links").get_by_role("link", name=f"All {name}")).to_have_attribute(
                "href", f"/products?categoryId={parent}")
            page.keyboard.press("Escape")
            print("PASS: the header's Categories panel links filter /products with ?categoryId=")

            # An old #category-<id> link chooses the category; Clear filters keeps unrelated query values.
            page.goto(base_url + f"/products?verification=legacy#category-{parent}")
            loaded()
            expect(page.locator("h1")).to_have_text(name)
            assert urlparse(page.url).fragment == ""
            assert parse_qs(urlparse(page.url).query).get("categoryId") == [str(parent)]
            page.get_by_role("button", name="Clear filters", exact=True).click()
            loaded()
            expect(page.locator("#catalog-status")).to_have_text(status_text(len(products), len(with_products)))
            assert parse_qs(urlparse(page.url).query) == {"verification": ["legacy"]}
            print("PASS: old #category-<id> links choose the category; Clear filters keeps other query values")

        # In stock only, price (Enter applies) and brand, each a chip; all checked against the real API.
        page.goto(base_url + "/products")
        loaded()
        in_stock_box.check()
        in_stock = [p for p in products if p["stockQuantity"] > 0]
        sections_in_stock = [c for c in ordered if any(p["categoryId"] == c for p in in_stock)]
        expect(page.locator("#catalog-status")).to_have_text(status_text(len(in_stock), len(sections_in_stock)))
        expect(page.get_by_role("button", name="Remove filter: In stock only")).to_be_visible()
        assert parse_qs(urlparse(page.url).query).get("inStock") == ["1"]
        page.get_by_role("button", name="Remove filter: In stock only").click()
        expect(in_stock_box).not_to_be_checked()
        prices = sorted(p["price"] for p in products)
        low, high = (format_price(prices[len(prices) // 4]), format_price(prices[len(prices) * 3 // 4]))
        page.get_by_label("Min", exact=True).fill(str(low))
        page.get_by_label("Max", exact=True).fill(str(high))
        page.get_by_label("Max", exact=True).press("Enter")
        loaded()
        ranged = api(f"/api/products?minPrice={low}&maxPrice={high}")
        expect(page.locator("#catalog-status")).to_have_text(status_text(len(ranged), len({p["categoryId"] for p in ranged})))
        expect(page.locator(".catalog-chip").filter(has_text="–")).to_have_count(1)
        page.get_by_label("Min", exact=True).fill(format_price(float(high) + 1))
        page.get_by_role("button", name="Apply", exact=True).click()
        expect(page.locator("#catalog-price-error")).to_have_text("The minimum price cannot be more than the maximum.")
        assert parse_qs(urlparse(page.url).query).get("minPrice") == [low]
        brands = api("/api/brands")
        if brands:
            page.get_by_role("button", name="Clear filters", exact=True).click()
            loaded()
            page.get_by_label("Brand", exact=True).select_option(str(brands[0]["id"]))
            loaded()
            branded = api(f'/api/products?brandId={brands[0]["id"]}')
            expect(page.locator("#catalog-status")).to_have_text(status_text(len(branded), len({p["categoryId"] for p in branded})))
            expect(page.get_by_role("button", name=f'Remove filter: {brands[0]["name"]}')).to_be_visible()
        print("PASS: In stock only, the price range (Enter and Apply, refused when min > max) and brand, each with a chip")

        page.set_viewport_size({"width": 375, "height": 812})
        page.goto(base_url + "/products")
        loaded()
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        page.set_viewport_size({"width": 1440, "height": 1000})

        # Search through the header (SCRUM-165): typing changes nothing, Enter or the button submits, × clears. The heading
        # is the bold quoted query and "search results", the line under it "N results", and the breadcrumb ends with the
        # query. The sidebar counts the matches and hides categories without one.
        search_box = page.locator("#site-search")
        stocked = next(p for p in products if p["stockQuantity"] > 0)
        detail = api(f'/api/products/{stocked["id"]}')
        product_requests = []
        page.on("request", lambda request: product_requests.append(request.url) if is_products_api_url(request.url) else None)
        page.goto(base_url + "/products")
        loaded()
        all_status = status_text(len(products), len(with_products))
        expect(page.locator(".site-search-hint")).to_be_visible()  # The typing hint is still there.
        page.locator("h1").click()
        page.keyboard.press("Control+k")
        expect(search_box).to_be_focused()
        expect(page.locator(".site-search-hint")).to_have_count(0)
        product_requests.clear()
        term = stocked["name"]
        search_box.press_sequentially(term[:4], delay=80)
        page.wait_for_timeout(800)
        assert product_requests == [], product_requests
        assert "search" not in parse_qs(urlparse(page.url).query)
        expect(page.locator("#catalog-status")).to_have_text(all_status)
        search_box.fill(term)
        search_box.press("Enter")
        loaded()
        matches = api("/api/products?" + urlencode({"search": term}))
        assert parse_qs(urlparse(page.url).query).get("search") == [term]
        expect(page.locator("h1")).to_have_text(f"“{term}” search results")
        expect(page.locator("h1 strong")).to_have_text(f"“{term}”")
        expect(page.locator("#catalog-status")).to_have_text(f'{len(matches)} {"result" if len(matches) == 1 else "results"}')
        expect(page.locator(".catalog-breadcrumb li").last).to_have_text(f"“{term}”")
        expect(page.locator(".product-card").filter(has=page.get_by_role("heading", name=stocked["name"], exact=True))).to_have_count(1)
        expect(page.locator(".category-section")).to_have_count(len({p["categoryId"] for p in matches}))
        for category_id in ordered:
            if by_id[category_id].get("parentId") in by_id:
                continue
            count = sum(1 for p in matches if p["categoryId"] in subtree(children, category_id))
            row = page.locator(".catalog-sidebar").get_by_role("link", name=re.compile("^" + re.escape(by_id[category_id]["name"]) + r"\s*\d+$"))
            expect(row).to_have_count(1 if count else 0)
        # The search button submits too, and a description word finds the product.
        word = detail["description"].split()[0]
        search_box.fill(word)
        page.locator(".site-search-button").click()
        loaded()
        expect(page.locator("h1 strong")).to_have_text(f"“{word}”")
        expect(page.locator(".product-card").filter(has=page.get_by_role("heading", name=stocked["name"], exact=True))).to_have_count(1)
        # × empties the field, drops the search and keeps the other filters; the focus goes back to the field.
        page.goto(base_url + "/products?" + urlencode({"search": word, "inStock": "1"}))
        loaded()
        expect(search_box).to_have_value(word)
        page.get_by_role("button", name="Clear search", exact=True).click()
        loaded()
        expect(search_box).to_have_value("")
        expect(search_box).to_be_focused()
        assert parse_qs(urlparse(page.url).query) == {"inStock": ["1"]}
        expect(page.locator("h1")).to_have_text("All products")
        expect(page.get_by_role("button", name="Clear search", exact=True)).to_have_count(0)
        # No match: the message and the hint line.
        search_box.fill("zzqqxx")
        search_box.press("Enter")
        loaded()
        expect(page.locator("#catalog-status")).to_have_text("No results for “zzqqxx”.")
        expect(page.locator(".empty-hint")).to_have_text("Check the spelling, try a shorter or more general word, or clear the filters.")
        expect(page.locator(".category-section")).to_have_count(0)
        empty = next((p for p in products if p["stockQuantity"] == 0), None)
        if empty:
            page.goto(base_url + "/products?" + urlencode({"search": empty["name"]}))
            loaded()
            card = page.locator(".product-card").filter(has=page.get_by_role("heading", name=empty["name"], exact=True))
            expect(card).to_have_count(1)
            expect(card.get_by_role("button", name="Out of stock", exact=True)).to_be_disabled()
            page.goto(base_url + f'/product?id={empty["id"]}')
            expect(page.locator(".stock")).to_have_text("Out of stock")
            expect(page.get_by_role("button", name="Out of stock", exact=True)).to_be_disabled()
        print("PASS: search on submit only (Enter or button, never while typing), × clears, results heading, counts, "
              "no results, Ctrl+K and hint kept, out-of-stock products found but not addable")
        # SCRUM-266: typing in the header search must not move a scrolled page (the header's scroll padding used to scroll
        # the page up by about 50 px with every letter). Real key presses, a wide and a narrow window.
        for width, height in ((1440, 1000), (375, 812)):
            page.set_viewport_size({"width": width, "height": height})
            page.goto(base_url + "/products")
            loaded()
            page.evaluate("window.scrollTo(0, 3000)")
            page.wait_for_timeout(300)
            scrolled = page.evaluate("scrollY")
            assert scrolled > 1000, f"The page did not scroll down at {width}px."
            # A real mouse click: locator.click() scrolls the element into view first, which a customer never does.
            box = search_box.bounding_box()
            page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
            assert page.evaluate("scrollY") == scrolled, f"Clicking the header search moved the page at {width}px."
            page.keyboard.type("sam", delay=80)
            page.wait_for_timeout(300)
            expect(search_box).to_have_value("sam")
            assert page.evaluate("scrollY") == scrolled, f"Typing in the header search moved the page at {width}px."
        page.set_viewport_size({"width": 1440, "height": 1000})
        print("PASS: typing in the header search leaves a scrolled page where it is, at 1440 and 375px")
        product_page_proof(browser, base_url, stocked, expect)
        card_proof(browser, base_url, expect)

        fixture_categories = [{"id": 41, "name": "Phones", "description": None}, {"id": 99, "name": "Tablets", "description": None}]
        fixture_products = [
            {"id": 7, "categoryId": 41, "name": "<img src=x onerror=alert(1)>", "description": "<script>alert(1)</script>",
             "price": 43000.50, "stockQuantity": 0, "inStock": False, "imageUrl": "javascript:alert(1)"},
            {"id": 8, "categoryId": 41, "name": "Invalid image URL", "description": None,
             "price": 1.25, "stockQuantity": 1, "inStock": True, "imageUrl": "https://["},
            {"id": 9, "categoryId": 41, "name": "Missing image", "description": None,
             "price": 5, "stockQuantity": 2, "inStock": True, "imageUrl": "/missing-image.jpg"},
        ]

        def mock(categories_body, products_body, category_status=200):
            page.unroute_all(behavior="wait")
            page.route("**/api/categories", lambda route: route.fulfill(status=category_status, json=categories_body))
            page.route("**/api/brands", lambda route: route.fulfill(json=[]))
            page.route(PRODUCTS_API, lambda route: route.fulfill(json=mock_products_response(products_body, route.request.url)))

        mock(fixture_categories, fixture_products)
        page.goto(base_url + "/products?verification=render")
        expect(page.locator("#catalog-status")).to_have_text("3 products in 1 section")
        expect(page.locator("#category-99")).to_have_count(0)
        expect(page.locator(".product-card h3").first).to_have_text(fixture_products[0]["name"])
        expect(page.locator(".price").first).to_contain_text("43.000,50")
        expect(page.locator(".image-placeholder")).to_have_count(3)
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        # Empty categories are omitted from normal browsing (SCRUM-190). A saved/direct
        # URL still opens that category and keeps its selected navigation context.
        empty_category = page.locator(".catalog-sidebar").get_by_role("link", name=re.compile(r"^Tablets\s*0$"))
        expect(empty_category).to_have_count(0)
        page.goto(base_url + "/products?verification=render&categoryId=99")
        expect(page.locator("#catalog-status")).to_have_text("No products available in this category yet.")
        expect(empty_category).to_be_visible()
        page.get_by_role("button", name="Clear filters", exact=True).click()
        expect(page.locator(".product-card")).to_have_count(3)
        in_stock_box.check()
        page.get_by_label("Min", exact=True).fill("100")
        page.get_by_label("Min", exact=True).press("Enter")
        expect(page.locator("#catalog-status")).to_have_text("No products match these filters.")
        expect(page.locator(".empty-hint")).to_be_visible()
        page.get_by_role("button", name="Clear filters", exact=True).click()
        expect(page.locator(".product-card")).to_have_count(3)
        print("PASS: real category IDs, empty category, no-match filters, TRY prices, safe text and image fallbacks")

        mock([], [])
        page.reload()
        expect(page.locator("#catalog-status")).to_contain_text("No products available yet.")
        expect(page.locator(".catalog-category-link")).to_have_count(1)  # Only "All products".
        print("PASS: empty catalog")

        mock({"title": "Unavailable"}, fixture_products, category_status=503)
        page.reload()
        expect(page.get_by_role("button", name="Try again")).to_be_visible()
        expect(page.locator("#catalog .category-section")).to_have_count(0)
        mock(fixture_categories, fixture_products)
        page.get_by_role("button", name="Try again").click()
        expect(page.locator(".product-card")).to_have_count(3)
        expect(page.get_by_role("button", name="Try again")).to_be_hidden()
        print("PASS: partial API failure clears results; retry recovers")

        mock(fixture_categories, {"unexpected": "object"})
        page.reload()
        expect(page.get_by_role("button", name="Try again")).to_be_visible()
        print("PASS: malformed API response")

        mock(fixture_categories, fixture_products)
        page.unroute(PRODUCTS_API)
        page.route(PRODUCTS_API, lambda route: route.abort())
        page.reload()
        expect(page.get_by_role("button", name="Try again")).to_be_visible()
        loaded()
        print("PASS: network failure")

        page.unroute_all(behavior="wait")
        pending = []
        page.route("**/api/categories", lambda route: pending.append((route, fixture_categories)))
        page.route("**/api/brands", lambda route: route.fulfill(json=[]))
        page.route(PRODUCTS_API, lambda route: pending.append(
            (route, mock_products_response(fixture_products, route.request.url))
        ))
        page.goto(base_url + "/products", wait_until="domcontentloaded")
        expect(page.locator("#catalog-status")).to_have_text("Loading products…")
        expect(page.locator("#catalog")).to_have_attribute("aria-busy", "true")
        # Route callbacks run while the Playwright event loop is pumped by locator checks.
        expect(page.locator("#retry")).to_be_hidden()
        assert len(pending) == 2
        for route, body in pending:
            route.fulfill(json=body)
        expect(page.locator(".product-card")).to_have_count(3)
        print("PASS: loading state transitions to populated catalog")
        assert not errors and not dialogs, (errors, dialogs)
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:5200")
    parser.add_argument("--browser-executable")
    parser.add_argument("--expect-seeded", action="store_true")
    args = parser.parse_args()
    verify(args.url.rstrip("/"), args.browser_executable, args.expect_seeded)
