#!/usr/bin/env python3
"""Check that the four roles and guests only reach their own pages and API.

Signs in the seeded demo accounts (docs/development/demo-data.md) and, for a guest, a customer, a sales manager, a product manager
and a support agent:

* opens every protected page and every /manage section. The allowed role sees the page; a guest is sent to the login
  page; any other role sees the "No access" block (a heading, the required role and a link to its own page) and no
  admin data: no management menu, no table and no data request answered with 200;
* calls one API endpoint of every role group: 401 for a guest, 403 for every other role and 200 for the role itself;
* reads the header's account menu, the footer and the management menu, and asserts that every link is one the role
  may open, and that each role is offered its own page.

Run it against a disposable local server only. It changes nothing.
"""
import argparse
import json
from pathlib import Path
from local_database import database_directory
import sys
import time
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_ACCOUNTS = database_directory(ROOT) / "demo-accounts.json"
ACCOUNTS = {
    "Customer": "customer@onlinestore.invalid",
    "SalesManager": "salesmanager@onlinestore.invalid",
    "ProductManager": "productmanager@onlinestore.invalid",
    "SupportAgent": "supportagent@onlinestore.invalid",
}
ROLES = (None, *ACCOUNTS)

CUSTOMER_PAGES = ("/dashboard", "/profile", "/checkout", "/orders", "/order-confirmation?orderId=1", "/wishlist")
PM_SECTIONS = ("/manage/deliveries", "/manage/reviews", "/manage/stock", "/manage/catalog", "/manage/low-stock")
SM_SECTIONS = ("/manage/invoices", "/manage/pricing", "/manage/discounts", "/manage/returns")


def page_rules():
    """[(path, roles that may open it)]. /manage is the overview of both managers."""
    rules = [(path, {"Customer"}) for path in CUSTOMER_PAGES]
    rules += [("/manage", {"ProductManager", "SalesManager"}), ("/support", {"SupportAgent"})]
    rules += [(path, {"ProductManager"}) for path in PM_SECTIONS]
    rules += [(path, {"SalesManager"}) for path in SM_SECTIONS]
    return rules


# One GET per role group. The allowed role gets 200; the server is the guard, the pages only follow it.
API = (
    ("/api/customer/orders", {"Customer"}),
    ("/api/sales/discounts", {"SalesManager"}),
    ("/api/sales/returns", {"SalesManager"}),
    ("/api/product-management/dashboard", {"ProductManager"}),
    ("/api/product-management/deliveries", {"ProductManager"}),
    ("/api/management/users", {"SalesManager", "ProductManager"}),
    ("/api/management/session", {"SalesManager", "ProductManager", "SupportAgent"}),
)

# Pages a role may open (frontend/src/lib/role-routes.js PROTECTED); every other path in a menu is public.
PROTECTED = {
    "/dashboard": {"Customer"}, "/profile": {"Customer"}, "/checkout": {"Customer"}, "/orders": {"Customer"},
    "/order-confirmation": {"Customer"}, "/deliveries": {"ProductManager"}, "/support": {"SupportAgent"},
    "/manage": {"ProductManager", "SalesManager"},
}
OWN_PAGE = {"Customer": "/dashboard", "SalesManager": "/manage", "ProductManager": "/manage", "SupportAgent": "/support"}
ADMIN_DATA = ("/api/sales/", "/api/product-management/", "/api/management/users")


def may_open(role, href):
    path = urlparse(href).path.rstrip("/") or "/"
    for prefix, roles in PROTECTED.items():
        if path == prefix or path.startswith(prefix + "/"):
            return role in roles
    return True


def expected_api_status(role, roles):
    return 401 if role is None else 200 if role in roles else 403


def verify(url, accounts_file, executable=None):
    from playwright.sync_api import expect, sync_playwright

    if urlparse(url).hostname not in ("localhost", "127.0.0.1"):
        raise ValueError("The role check signs in the demo accounts: local servers only.")
    passwords = json.loads(Path(accounts_file).read_text(encoding="utf-8"))
    problems, errors, checks = [], [], 0

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, **({"executable_path": executable} if executable else {}))
        try:
            for role in ROLES:
                who = role or "guest"
                context = browser.new_context(viewport={"width": 1280, "height": 900}, reduced_motion="reduce")
                if role:
                    for attempt in range(2):
                        token = context.request.get(url + "/api/auth/csrf").json()["token"]
                        response = context.request.post(url + "/api/auth/login", headers={"X-CSRF-TOKEN": token},
                                                        data={"email": ACCOUNTS[role], "password": passwords[ACCOUNTS[role]]})
                        if response.status != 429 or attempt:
                            break
                        print("Login limit reached; waiting 61 s.")
                        time.sleep(61)
                    assert response.status == 200, f"Login failed for the demo {who}: {response.status}"

                # The API answers 401, 403 or 200 by role.
                for path, roles in API:
                    status = context.request.get(url + path).status
                    checks += 1
                    if status != expected_api_status(role, roles):
                        problems.append(f"{who}: GET {path} answered {status}, expected {expected_api_status(role, roles)}")

                page = context.new_page()
                page.on("pageerror", lambda error, where=who: errors.append(f"{where}: {error}"))
                data = []
                page.on("response", lambda response: data.append(response) if response.status == 200 and any(
                    part in response.url for part in ADMIN_DATA) else None)

                # Menus: the account menu, the footer and (for managers) the management menu.
                page.goto(url + "/", wait_until="networkidle")
                links = page.locator("footer a[href^='/']").evaluate_all("links => links.map(a => a.getAttribute('href'))")
                if role:
                    page.locator("#user-name").click()
                    links += page.locator("#account-menu-list a").evaluate_all("links => links.map(a => a.getAttribute('href'))")
                    if OWN_PAGE[role] not in links:
                        problems.append(f"{who}: the account menu does not offer {OWN_PAGE[role]}")
                # A guest is offered Orders and Wishlist on purpose: those pages ask the guest to log in.
                for href in links if role else []:
                    checks += 1
                    if not may_open(role, href):
                        problems.append(f"{who}: a menu offers {href}, which the role may not open")

                for path, roles in page_rules():
                    data.clear()
                    checks += 1
                    page.goto(url + path, wait_until="networkidle")
                    landed = urlparse(page.url)
                    no_access = page.get_by_role("alert").filter(has=page.get_by_role("heading", name="No access"))
                    if role is None:
                        if landed.path != "/login":
                            problems.append(f"guest: {path} did not send the visitor to /login (ended on {landed.path})")
                        continue
                    if role in roles:
                        if no_access.count():
                            problems.append(f"{who}: {path} shows No access to its own role")
                        if landed.path.rstrip("/") != urlparse(path).path:
                            problems.append(f"{who}: {path} ended on {landed.path}")
                        continue
                    try:
                        expect(no_access).to_be_visible(timeout=10000)
                        # A visitor who is no manager at all is stopped by the panel's own guard first.
                        manager = role in ("ProductManager", "SalesManager")
                        needed = "ProductManager or SalesManager" if path.startswith("/manage") and not manager \
                            else " or ".join(sorted(roles))
                        expect(no_access).to_contain_text(f"{needed} account is required")
                        expect(no_access.get_by_role("link", name="Go to")).to_have_attribute("href", OWN_PAGE[role])
                    except AssertionError as error:
                        problems.append(f"{who}: {path} has no clear No access block ({str(error).splitlines()[0]})")
                    if page.locator(".admin-nav, table").count():
                        problems.append(f"{who}: {path} shows a management menu or a table")
                    if data:
                        problems.append(f"{who}: {path} loaded admin data: {[r.url.replace(url, '') for r in data]}")
                # Each manager's menu lists only its own sections.
                if role in ("SalesManager", "ProductManager"):
                    page.goto(url + "/manage", wait_until="networkidle")
                    menu = page.locator(".admin-nav-link").evaluate_all("links => links.map(a => a.getAttribute('href'))")
                    own = set(SM_SECTIONS if role == "SalesManager" else PM_SECTIONS) - {"/manage/low-stock"}
                    checks += 1
                    if set(menu) != own | {"/manage"}:
                        problems.append(f"{who}: the management menu is {menu}, expected {sorted(own | {'/manage'})}")
                print(f"Checked {who}: {len(problems)} problem(s) so far")
                context.close()
        finally:
            browser.close()

    if errors:
        print("\nPage errors:\n" + "\n".join(errors))
    if problems:
        print("\nRole problems:\n" + "\n".join(problems))
    print(f"\n{checks} checks, {len(problems)} role problem(s), {len(errors)} page error(s).")
    return not problems and not errors


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--url", default="http://127.0.0.1:5200")
    parser.add_argument("--accounts-file", default=str(DEFAULT_ACCOUNTS), help="the demo credential file written by --seed-demo")
    parser.add_argument("--browser-executable")
    args = parser.parse_args()
    sys.exit(0 if verify(args.url.rstrip("/"), args.accounts_file, args.browser_executable) else 1)
