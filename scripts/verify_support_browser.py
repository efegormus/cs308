#!/usr/bin/env python3
"""Exercise live support (guest, customer and two agents) against a disposable local server.

The check registers its own accounts and writes real conversations, messages and private attachment files. It also closes
every waiting chat to reach an empty queue, so it must never be pointed at the demonstration database. SignalR calls that the screens do not expose (a lost race, a forbidden read) are
made from the browser page with a small WebSocket client, so they use the same cookies and origin as the real screens.
"""
import argparse
from datetime import datetime
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import tempfile
import time
from urllib.parse import urlparse
import uuid

from playwright.sync_api import expect, sync_playwright

# A minimal client for the JSON hub protocol: negotiate, handshake, one invocation, then close.
HUB_CLIENT = r"""
window.hubCall = (target, args) => new Promise(async resolve => {
  try {
    const negotiated = await fetch('/hubs/support/negotiate?negotiateVersion=1', { method: 'POST', credentials: 'include' });
    if (!negotiated.ok) return resolve({ error: 'negotiate ' + negotiated.status });
    const info = await negotiated.json();
    const token = info.connectionToken || info.connectionId;
    const socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/hubs/support?id=' + encodeURIComponent(token));
    const sep = String.fromCharCode(30);
    let shaken = false;
    const timer = setTimeout(() => { try { socket.close(); } catch (e) {} resolve({ error: 'timeout' }); }, 20000);
    socket.onopen = () => socket.send(JSON.stringify({ protocol: 'json', version: 1 }) + sep);
    socket.onerror = () => { clearTimeout(timer); resolve({ error: 'socket' }); };
    socket.onmessage = event => {
      for (const raw of String(event.data).split(sep)) {
        if (!raw) continue;
        const message = JSON.parse(raw);
        if (!shaken) {
          shaken = true;
          if (message.error) { clearTimeout(timer); socket.close(); return resolve({ error: message.error }); }
          socket.send(JSON.stringify({ type: 1, invocationId: '1', target, arguments: args }) + sep);
        } else if (message.type === 3 && message.invocationId === '1') {
          clearTimeout(timer); socket.close();
          resolve(message.error ? { error: message.error } : { result: message.result });
        }
      }
    };
  } catch (error) { resolve({ error: String(error) }); }
});
"""

# What a sighted keyboard user sees: the focused element has a ring, both are on the screen and nothing covers it.
FOCUS_STATE = """() => {
  const e = document.activeElement, r = e.getBoundingClientRect(), s = getComputedStyle(e);
  const ring = parseFloat(s.outlineWidth) + parseFloat(s.outlineOffset);
  const top = document.elementFromPoint(r.left + Math.min(r.width / 2, 40), r.top + Math.min(r.height / 2, 12));
  return { ring: e.matches(':focus-visible') && s.outlineStyle === 'solid' && parseFloat(s.outlineWidth) >= 2,
    onScreen: r.top - ring >= 0 && r.bottom + ring <= innerHeight, uncovered: Boolean(top) && (e.contains(top) || top.contains(e)) };
}"""

# Contrast of an element's text on what is really painted behind it (color-mix and see-through fills included).
CONTRAST = """(e, theme) => {
  document.documentElement.dataset.theme = theme;
  const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  paint.fillStyle = '#fff'; paint.fillRect(0, 0, 1, 1); // the browser's own page color, under everything
  const light = color => {
    paint.fillStyle = color; paint.fillRect(0, 0, 1, 1);
    const [r, g, b] = [...paint.getImageData(0, 0, 1, 1).data].map(v => v / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const chain = []; for (let n = e; n; n = n.parentElement) chain.unshift(n);
  let back = 1; for (const n of chain) back = light(getComputedStyle(n).backgroundColor);
  const text = light(getComputedStyle(e).color);
  return (Math.max(back, text) + 0.05) / (Math.min(back, text) + 0.05);
}"""

PDF = b"%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n"
PNG = bytes.fromhex("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63f8cfc0f01f00050001ff89993d1d0000000049454e44ae426082")
MP4 = bytes.fromhex("0000001866747970" "6d70343200000000" "6d70343269736f6d") + b"\x00" * 64


def verify_agent_screen(url, context, agent_hub, customers, lose_claim, errors):
    """SCRUM-248: the agent workspace by keyboard at 1280 and 375 px, unread marks, a lost connection and an empty queue.

    customers maps three conversation ids to a function that sends text as that customer. The first is already claimed by
    this agent; the other two are waiting. lose_claim makes the other agent claim a conversation.
    """
    claimed, first, second = customers
    refused = []

    def open_screen(width, height, blocked=False):
        page = context.new_page()
        page.set_viewport_size({"width": width, "height": height})
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("response", lambda response: refused.append(response.url) if response.status == 429 else None)
        page.clock.install()
        # The test can cut the socket, also at the moment the page calls drop_at, refuse new sockets, and hide
        # QueueChanged to make a lost claim repeatable.
        net = {"blocked": blocked, "mute": False, "drop_at": None, "sockets": []}

        def socket(client):
            server = client.connect_to_server()
            server.on_message(lambda data: None if net["mute"] and "QueueChanged" in str(data) else client.send(data))

            def from_page(data):
                if net["drop_at"] and f'"target":"{net["drop_at"]}"' in str(data):
                    net.update(drop_at=None, blocked=True)
                    client.close(code=1011, reason="cut by the check")
                else:
                    server.send(data)

            client.on_message(from_page)
            net["sockets"].append(client)

        page.route("**/hubs/support/negotiate**", lambda route: route.abort() if net["blocked"] else route.continue_())
        page.route_web_socket("**/hubs/support**", socket)
        page.goto(url + "/support")
        return page, net

    def banner(page):
        return page.locator(".support-banner[role=status]")

    def heading(page):
        return page.locator(".support-thread h2")

    def reply(page):
        return page.locator(".support-composer textarea")

    def button(page, name):
        return page.get_by_role("button", name=name, exact=True)

    def own(page, chat):
        return page.locator(".support-chat-button", has_text=f"Conversation {chat} ")

    def message(page, text):
        return page.locator(".support-message-body", has_text=re.compile(f"^{re.escape(text)}$"))

    def cut(page, net):
        net["blocked"] = True
        net["sockets"][-1].close(code=1011, reason="cut by the check")
        expect(banner(page)).to_contain_text("Connection lost. Reconnecting", timeout=20000)

    def focus_shown(page, locator, step):
        expect(locator, f"The focus is not where it should be after: {step}").to_be_focused(timeout=20000)
        state = page.evaluate(FOCUS_STATE)
        assert all(state.values()), f"The focus cannot be seen after {step}: {state}"

    def tab_to(page, locator, step, key="Tab"):
        locator.wait_for()
        for _ in range(60):
            page.keyboard.press(key)
            if locator.evaluate("e => e === document.activeElement"):
                return focus_shown(page, locator, step)
        raise AssertionError(f"Could not reach with {key}: {step}")

    def fits(page, step):
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"The page scrolls sideways: {step}"

    def readable(locator, what):
        for theme in ("light", "dark"):
            ratio = locator.evaluate(CONTRAST, theme)
            assert ratio >= 4.5, f"{what} has a contrast of {ratio:.2f}:1 in the {theme} theme."
        locator.evaluate("() => { delete document.documentElement.dataset.theme; }")

    desk, desk_net = open_screen(1280, 900)
    phone, _ = open_screen(375, 812)
    for page, width, chat in ((desk, 1280, first), (phone, 375, second)):
        # Claim, Send, Close and Keep open with the keyboard only; the focus stays visible after every step.
        tab_to(page, button(page, f"Claim conversation {chat}"), f"Tab to Claim at {width}px")
        page.keyboard.press("Enter")
        focus_shown(page, heading(page), f"Claim at {width}px")
        expect(heading(page)).to_contain_text(f"Conversation {chat}")
        fits(page, f"claimed chat at {width}px")
        tab_to(page, reply(page), f"Tab to Reply at {width}px")
        for text in (f"K1 {width}", f"K2 {width}"):  # the second one is typed without touching anything in between
            page.keyboard.type(text)
            page.keyboard.press("Enter")
            expect(message(page, text)).to_be_visible(timeout=20000)
            expect(reply(page)).to_have_value("")
            focus_shown(page, reply(page), f"Enter sends at {width}px")
        page.keyboard.type(f"K3 {width}")
        tab_to(page, button(page, "Send"), f"Tab to Send at {width}px")
        page.keyboard.press("Enter")
        expect(message(page, f"K3 {width}")).to_be_visible(timeout=20000)
        focus_shown(page, reply(page), f"the Send button at {width}px")
        tab_to(page, button(page, "Close conversation"), f"Shift+Tab to Close at {width}px", "Shift+Tab")
        page.keyboard.press("Enter")
        focus_shown(page, button(page, "Keep open"), f"Close conversation at {width}px")
        page.keyboard.press("Enter")
        focus_shown(page, button(page, "Close conversation"), f"Keep open at {width}px")
        readable(page.locator(".support-status--open"), "The Active badge")
    print("PASS: the agent claims, sends and cancels a close by keyboard at 1280 and 375px with the focus always visible; the Active badge is readable in both themes")

    # Three active chats: after a reload the agent hears all of them, not only the open one.
    desk.reload()
    own(desk, second).click()
    expect(message(desk, "K3 375")).to_be_visible(timeout=20000)
    customers[claimed]("U1 before the cut")
    expect(own(desk, claimed).locator(".support-unread")).to_be_visible(timeout=20000)
    expect(desk.locator(".support-unread")).to_have_count(1)
    # Every chat gets a message while the connection is down. The old mark stays, the missed chat gets one, the open one none.
    cut(desk, desk_net)
    for chat, send in customers.items():
        send(f"U2 during the cut {chat}")
    desk_net["blocked"] = False
    desk.clock.fast_forward(31000)
    expect(banner(desk)).to_have_count(0, timeout=20000)
    expect(message(desk, f"U2 during the cut {second}")).to_be_visible(timeout=20000)
    for chat in (claimed, first):
        expect(own(desk, chat).locator(".support-unread")).to_be_visible(timeout=20000)
    expect(desk.locator(".support-unread")).to_have_count(2)
    for chat, send in customers.items():
        send(f"U3 after the cut {chat}")  # the open chat was joined twice by now: still delivered once
    expect(message(desk, f"U3 after the cut {second}")).to_be_visible(timeout=20000)
    for left, chat in ((1, claimed), (0, first), (0, second)):
        own(desk, chat).click()
        expect(message(desk, f"U3 after the cut {chat}")).to_be_visible(timeout=20000)
        expect(desk.locator(".support-unread")).to_have_count(left)
        shown = desk.locator(".support-message-body").all_inner_texts()
        assert len(shown) == len(set(shown)) and f"U2 during the cut {chat}" in shown, shown
    expect(desk.locator(".support-banner--error")).to_have_count(0)
    print("PASS: with three active chats, unread marks survive a reconnect, missed messages are marked, and every message shows once")

    # The connection stays away: one clear message, one Reconnect button, and the focus is kept.
    for width in (1280, 375):
        page, net = open_screen(width, 900)
        own(page, second).click()
        expect(reply(page)).to_be_visible(timeout=20000)
        expect(page.locator(".support-context")).to_contain_text("Guest", timeout=20000)
        cut(page, net)
        readable(banner(page), "The connection message")
        for _ in range(12):
            page.clock.fast_forward(31000)
            page.wait_for_timeout(200)
            if button(page, "Reconnect").count():
                break
        expect(banner(page)).to_contain_text("No connection to support chat. New chats and messages will not arrive until you reconnect.")
        expect(page.locator(".support-banner")).to_have_count(1)
        fits(page, f"connection lost at {width}px")
        tab_to(page, button(page, "Reconnect"), f"Shift+Tab to Reconnect at {width}px", "Shift+Tab")
        page.keyboard.press("Enter")
        expect(button(page, "Reconnect")).not_to_have_attribute("aria-disabled", "true", timeout=20000)
        focus_shown(page, button(page, "Reconnect"), f"a failed Reconnect at {width}px")
        net["blocked"] = False
        page.keyboard.press("Enter")
        expect(page.locator(".support-banner")).to_have_count(0, timeout=20000)
        focus_shown(page, heading(page), f"Reconnect at {width}px")
        page.close()
        page, net = open_screen(width, 900, blocked=True)
        expect(banner(page)).to_contain_text("No connection to support chat.", timeout=20000)
        expect(page.locator(".support-sidebar")).to_contain_text("The queue appears after you reconnect.")
        expect(button(page, "Try again")).to_have_count(0)
        expect(page.locator(".support-count")).to_have_count(0)  # no "Waiting 0" for a queue that was never read
        net["blocked"] = False
        button(page, "Reconnect").click()
        expect(own(page, second)).to_be_visible(timeout=20000)
        # A connection that drops while the lists load is still retried, so the page must not say that it gave up.
        net["drop_at"] = "WatchQueue"
        page.reload()
        expect(banner(page)).to_contain_text("Connection lost. Reconnecting", timeout=20000)
        expect(button(page, "Reconnect")).to_have_count(0)
        net["blocked"] = False
        page.clock.fast_forward(31000)
        expect(own(page, second)).to_be_visible(timeout=20000)
        expect(page.locator(".support-banner")).to_have_count(0)
        page.close()
    print("PASS: a lost connection shows one clear message with Reconnect at 1280 and 375px, and the screen recovers")

    # A claim lost to the other agent: the row goes away and the focus moves to the queue's heading.
    waiting = agent_hub("Queue", 0)["result"]
    assert waiting, "The check needs one more waiting chat; seed the database with --seed-demo."
    lost = waiting[0]["id"]
    tab_to(desk, button(desk, f"Claim conversation {lost}"), "Shift+Tab to a claim that will be lost", "Shift+Tab")
    desk_net["mute"] = True
    lose_claim(lost)
    desk.keyboard.press("Enter")
    expect(desk.get_by_role("alert")).to_contain_text("Another agent already claimed this conversation.", timeout=20000)
    focus_shown(desk, desk.locator("#support-queue-title"), "a lost Claim")
    desk_net["mute"] = False

    # Yes, close by keyboard at both widths.
    phone.reload()
    for page, width, chat in ((desk, 1280, first), (phone, 375, second)):
        own(page, chat).focus()
        page.keyboard.press("Enter")
        focus_shown(page, heading(page), f"opening an own chat at {width}px")
        tab_to(page, button(page, "Close conversation"), f"Tab to Close at {width}px")
        # At the bottom edge of the screen the confirm buttons open half outside it, so the page has to scroll.
        button(page, "Close conversation").evaluate("e => scrollBy(0, e.getBoundingClientRect().bottom + 8 - innerHeight)")
        page.keyboard.press("Enter")
        focus_shown(page, button(page, "Keep open"), f"Close conversation at {width}px")
        tab_to(page, button(page, "Yes, close"), f"Shift+Tab to Yes, close at {width}px", "Shift+Tab")
        page.keyboard.press("Enter")
        expect(page.get_by_text("This conversation is closed.")).to_be_visible(timeout=20000)
        focus_shown(page, heading(page), f"Yes, close at {width}px")
        readable(page.locator(".support-status--closed"), "The Closed badge")
    print("PASS: closing a chat by keyboard and losing a claim keep the focus visible")

    # Empty queue, live on both screens. This closes chats that the seed left waiting, hence --disposable-database.
    while waiting := agent_hub("Queue", 0)["result"]:
        for chat in waiting:
            assert "result" in agent_hub("Claim", chat["id"]) and "result" in agent_hub("Close", chat["id"])
    for page in (desk, phone):
        expect(page.get_by_text("No one is waiting.")).to_be_visible(timeout=20000)
        expect(page.locator(".support-sidebar section").first.locator(".support-count")).to_have_text("0")
        fits(page, "empty queue")
    assert not refused, f"Rate limited: {refused}"
    print("PASS: an empty queue says that no one is waiting at 1280 and 375px, and nothing was rate limited")


def verify(url, assembly, executable=None):
    if urlparse(url).hostname not in ("localhost", "127.0.0.1"):
        raise ValueError("Support verification is restricted to a disposable local server.")
    url = url.rstrip("/")
    assembly = Path(assembly).resolve()
    if not assembly.is_file():
        raise ValueError("Supply the published OnlineStore.dll for the trusted role-assignment fixture.")
    suffix = uuid.uuid4().hex[:12]
    password = secrets.token_urlsafe(24)
    emails = {name: f"{name}-{suffix}@example.com" for name in ("buyer", "other", "agent1", "agent2")}
    work = Path(tempfile.mkdtemp(prefix="support-check-"))
    files = {"report.pdf": PDF, "photo.png": PNG, "clip.mp4": MP4, "agent-note.pdf": PDF + b"agent"}
    for name, data in files.items():
        (work / name).write_bytes(data)
    errors = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, **({"executable_path": executable} if executable else {}))
        contexts = {name: browser.new_context(viewport={"width": 1280, "height": 900}) for name in (*emails, "guest")}
        for context in contexts.values():
            context.add_init_script(HUB_CLIENT)

        def post(who, path, body=None):
            context = contexts[who]
            for attempt in range(2):
                token = context.request.get(url + "/api/auth/csrf").json()["token"]
                response = context.request.post(url + path, data=body if body is not None else {}, headers={"X-CSRF-TOKEN": token})
                if response.status != 429 or attempt:
                    return response
                time.sleep(61)

        def page_of(who, path):
            page = contexts[who].new_page()
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(url + path)
            return page

        def hub(page, target, *args):
            return page.evaluate("([target, args]) => hubCall(target, args)", [target, list(args)])

        def start_chat(page):
            # Starting a chat is limited to five a minute per source address, so one retry waits the window out.
            for attempt in range(2):
                with page.expect_response(lambda r: r.url.endswith("/api/chat/conversations") and r.request.method == "POST") as started:
                    page.locator(".chat-launcher").click()
                if started.value.status != 429 or attempt:
                    break
                time.sleep(61)
                page.reload()
            assert started.value.status in (200, 201), started.value.status
            return started.value.json()["id"]

        def history(page, chat):
            result = hub(page, "History", chat, 0)
            assert "result" in result, result
            return result["result"]["messages"]

        def reading_denied(page, chat, label):
            for target in ("History", "CustomerContext"):
                result = hub(page, target, chat, 0) if target == "History" else hub(page, target, chat)
                assert "error" in result and "result" not in result, f"{label} could read {target} of conversation {chat}."
            assert hub(page, "Send", chat, "intruder").get("error"), f"{label} could send into conversation {chat}."

        try:
            for who in emails:
                response = post(who, "/api/auth/register", {
                    "name": f"{who} Support", "email": emails[who], "taxId": "10000000146",
                    "homeAddress": "Private support check address 7", "password": password})
                assert response.status == 201, f"Fixture registration failed for {who}."
            for who in ("agent1", "agent2"):
                subprocess.run(["dotnet", str(assembly), "--set-role", emails[who], "SupportAgent"], cwd=assembly.parent,
                               env=os.environ.copy(), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
            for who in emails:
                assert post(who, "/api/auth/login", {"email": emails[who], "password": password}).status == 200

            # The signed-in customer has a cart, a wishlist and an order for the agent to see.
            products = contexts["buyer"].request.get(url + "/api/products").json()
            bought, in_cart, wished = [p for p in products if p["stockQuantity"] >= 3 and p["price"] > 0][:3]
            assert post("buyer", "/api/cart/items", {"productId": bought["id"], "quantity": 1}).status == 200
            quote = contexts["buyer"].request.get(url + "/api/customer/checkout").json()
            assert post("buyer", "/api/customer/checkout", {
                "cartId": quote["cartId"], "idempotencyKey": str(uuid.uuid4()), "quoteToken": quote["quoteToken"],
                "payment": {"number": "4242424242424242", "expiryMonth": 12, "expiryYear": datetime.now().year + 1,
                            "securityCode": "123"}}).status == 201
            assert post("buyer", "/api/cart/items", {"productId": in_cart["id"], "quantity": 2}).status == 200
            assert post("buyer", f'/api/customer/wishlist/{wished["id"]}').status == 204

            # 1. Both agents already watch the queue when the guest and the customer start chatting.
            agent1 = page_of("agent1", "/support")
            agent2 = page_of("agent2", "/support")
            for page in (agent1, agent2):
                expect(page.get_by_role("heading", name="Waiting")).to_be_visible()
            guest_page = page_of("guest", "/")
            guest_chat = start_chat(guest_page)
            buyer_page = page_of("buyer", "/")
            buyer_chat = start_chat(buyer_page)
            for page in (agent1, agent2):
                for chat in (guest_chat, buyer_chat):
                    expect(page.get_by_role("button", name=f"Claim conversation {chat}")).to_be_visible(timeout=20000)
            expect(guest_page.locator(".chat-status")).to_contain_text("Waiting for a support agent")
            print("PASS: a guest chat and a customer chat reach both waiting queues live, without reloading the agent pages")

            # 2. Two agents race for one conversation through the hub: exactly one wins, the loser reads nothing.
            for page in (agent1, agent2):
                page.evaluate(f"window.__race = hubCall('Claim', [{buyer_chat}]); 0")
            results = [agent1.evaluate("window.__race"), agent2.evaluate("window.__race")]
            winners = [r for r in results if "result" in r]
            losers = [r for r in results if "error" in r]
            assert len(winners) == 1 and len(losers) == 1, results
            assert "409" in losers[0]["error"], losers
            win_page, win_who, lose_page = (agent1, "agent1", agent2) if "result" in results[0] else (agent2, "agent2", agent1)
            other_page = page_of("other", "/")
            for page, label in ((lose_page, "the losing agent"), (other_page, "another customer")):
                reading_denied(page, buyer_chat, label)
            print(f"PASS: two agents raced for one conversation: exactly one claim won ({win_who}), the other got 409 and cannot read or write")

            # 3. The winner claims the guest chat through the screen; text flows both ways and in order.
            win_page.reload()
            expect(win_page.get_by_role("button", name=f"Claim conversation {guest_chat}")).to_be_visible(timeout=20000)
            win_page.get_by_role("button", name=f"Claim conversation {guest_chat}").click()
            expect(guest_page.locator(".chat-status")).to_contain_text("A support agent is with you", timeout=20000)
            expect(lose_page.get_by_role("button", name=f"Claim conversation {guest_chat}")).to_have_count(0, timeout=20000)
            guest_page.locator(".chat-form textarea").fill("G1 hello from the guest")
            guest_page.locator(".chat-form textarea").press("Enter")
            expect(win_page.locator(".support-message-body", has_text="G1 hello from the guest")).to_be_visible(timeout=20000)
            win_page.locator(".support-composer textarea").fill("G2 hello from the agent")
            win_page.locator(".support-composer textarea").press("Enter")
            expect(guest_page.locator(".chat-body", has_text="G2 hello from the agent")).to_be_visible(timeout=20000)
            print("PASS: the guest and the agent exchange live text through the screens")

            # 4. The customer chat: text and every attachment type both ways.
            win_page.get_by_role("button", name=f"Conversation {buyer_chat}", exact=False).click()
            buyer_page.locator(".chat-form textarea").fill("C1 hello from the customer")
            buyer_page.locator(".chat-form textarea").press("Enter")
            expect(win_page.locator(".support-message-body", has_text="C1 hello from the customer")).to_be_visible(timeout=20000)
            buyer_page.locator(".chat-file-input").set_input_files(str(work / "report.pdf"))
            buyer_page.locator(".chat-form textarea").fill("C2 the report")
            buyer_page.locator(".chat-form button[type=submit]").click()
            expect(win_page.locator(".support-message-body", has_text="C2 the report")).to_be_visible(timeout=20000)
            win_page.locator(".support-composer textarea").fill("A1 got it")
            win_page.locator(".support-composer textarea").press("Enter")
            expect(buyer_page.locator(".chat-body", has_text="A1 got it")).to_be_visible(timeout=20000)
            win_page.locator(".support-composer input[type=file]").set_input_files(str(work / "photo.png"))
            win_page.locator(".support-composer textarea").fill("A2 a picture")
            win_page.locator(".support-composer button[type=submit]").click()
            expect(buyer_page.locator(".chat-body", has_text="A2 a picture")).to_be_visible(timeout=20000)
            buyer_page.locator(".chat-file-input").set_input_files(str(work / "clip.mp4"))
            buyer_page.locator(".chat-form textarea").fill("C3 a clip")
            buyer_page.locator(".chat-form button[type=submit]").click()
            expect(win_page.locator(".support-message-body", has_text="C3 a clip")).to_be_visible(timeout=20000)
            expected = ["C1 hello from the customer", "C2 the report", "A1 got it", "A2 a picture", "C3 a clip"]
            stored = history(win_page, buyer_chat)
            assert [m["body"] for m in stored] == expected, [m["body"] for m in stored]
            assert [m["sender"] for m in stored] == ["Customer", "Customer", "Agent", "Agent", "Customer"], [m["sender"] for m in stored]
            names = {m["body"]: [a["fileName"] for a in m["attachments"]] for m in stored}
            assert names["C2 the report"] == ["report.pdf"] and names["A2 a picture"] == ["photo.png"] and names["C3 a clip"] == ["clip.mp4"]
            print("PASS: customer and agent exchange text, a PDF, an image and a video live; history keeps the order")

            # 5. Downloads: participants get the exact bytes; everybody else gets 404.
            def download(who, chat, attachment):
                return contexts[who].request.get(f"{url}/api/chat/conversations/{chat}/attachments/{attachment}")

            for message in stored:
                for attachment in message["attachments"]:
                    want = files[attachment["fileName"]]
                    for who in ("buyer", win_who):
                        got = download(who, buyer_chat, attachment["id"])
                        assert got.status == 200 and got.body() == want, f"{who} could not download {attachment['fileName']}."
                    for who in ("other", "guest", "agent2" if win_who == "agent1" else "agent1"):
                        assert download(who, buyer_chat, attachment["id"]).status == 404, f"{who} could download a private file."
            print("PASS: attachments download byte for byte for the two participants and answer 404 to everyone else, the losing agent included")

            # 6. Reload and reconnect: the persisted history returns in order without duplicates.
            buyer_page.reload()
            buyer_page.locator(".chat-launcher").click()
            expect(buyer_page.locator(".chat-body", has_text="C3 a clip")).to_be_visible(timeout=20000)
            shown = buyer_page.locator(".chat-body").all_inner_texts()
            assert [t for t in shown if t in expected] == expected, shown
            win_page.reload()
            win_page.get_by_role("button", name=f"Conversation {buyer_chat}", exact=False).click()
            expect(win_page.locator(".support-message-body", has_text="C3 a clip")).to_be_visible(timeout=20000)
            shown = win_page.locator(".support-message-body").all_inner_texts()
            assert shown == expected, shown
            ids = [m["id"] for m in history(win_page, buyer_chat)]
            assert ids == sorted(set(ids)), "History repeated or reordered a message."
            offline_text = "C4 sent while the agent was offline"
            win_page.context.set_offline(True)
            buyer_page.locator(".chat-form textarea").fill(offline_text)
            buyer_page.locator(".chat-form textarea").press("Enter")
            expect(buyer_page.locator(".chat-body", has_text=offline_text)).to_be_visible(timeout=20000)
            win_page.context.set_offline(False)
            win_page.reload()
            win_page.get_by_role("button", name=f"Conversation {buyer_chat}", exact=False).click()
            expect(win_page.locator(".support-message-body", has_text=offline_text)).to_be_visible(timeout=30000)
            shown = win_page.locator(".support-message-body").all_inner_texts()
            assert shown == expected + [offline_text], shown
            print("PASS: after reload and after a lost connection both sides show the persisted history in order, once each")

            # 7. Context: the customer's data for the assigned agent, nothing private, nothing for a guest.
            win_page.get_by_role("button", name=f"Conversation {buyer_chat}", exact=False).click()
            context_panel = win_page.locator("[aria-label='Customer context']")
            expect(context_panel).to_contain_text(emails["buyer"], timeout=20000)
            expect(context_panel).to_contain_text(in_cart["name"])
            expect(context_panel).to_contain_text(wished["name"])
            expect(context_panel).to_contain_text("Order ")
            refresh = context_panel.get_by_role("button", name="Refresh details")
            expect(context_panel).to_contain_text("2 × " + in_cart["name"])
            assert post("buyer", "/api/cart/items", {"productId": in_cart["id"], "quantity": 1}).status == 200
            refresh.click()
            expect(context_panel).to_contain_text("3 × " + in_cart["name"], timeout=20000)
            expect(win_page.locator(".support-message-body", has_text=offline_text)).to_be_visible()
            full = hub(win_page, "CustomerContext", buyer_chat)["result"]
            raw = json.dumps(full)
            for private in ("10000000146", "Private support check address", "passwordHash", "taxId", "homeAddress", password):
                assert private not in raw, f"The customer context leaked {private!r}."
            assert any(i["productId"] == in_cart["id"] for i in full["cart"]) and full["orders"] and full["wishlist"]
            win_page.get_by_role("button", name=f"Conversation {guest_chat}", exact=False).click()
            expect(win_page.locator("[aria-label='Customer context']")).to_contain_text("Guest: no account, cart or order history.", timeout=20000)
            expect(refresh).to_have_count(0)
            expect(context_panel).not_to_contain_text(emails["buyer"])
            guest_context = hub(win_page, "CustomerContext", guest_chat)["result"]
            assert guest_context["customerId"] is None and not guest_context["cart"] and not guest_context["wishlist"] and not guest_context["orders"]
            assert hub(buyer_page, "CustomerContext", buyer_chat).get("error"), "A customer read its own agent context."
            assert hub(guest_page, "CustomerContext", guest_chat).get("error"), "A guest read its own agent context."
            print("PASS: the assigned agent sees cart, orders, delivery status and wishlist of a customer, no private fields, and nothing for a guest")

            # A second tab restores the same saved ID but never receives the live close.
            resume = buyer_page.evaluate("sessionStorage.getItem('siesta.support-chat')")
            assert resume
            offline = page_of("buyer", "/")
            offline.evaluate("key => sessionStorage.setItem('siesta.support-chat', key)", resume)

            # 8. Closing: readable afterwards, but nothing can be sent.
            win_page.get_by_role("button", name=f"Conversation {buyer_chat}", exact=False).click()
            win_page.get_by_role("button", name="Close conversation").click()
            win_page.get_by_role("button", name="Yes, close").click()
            expect(win_page.get_by_text("This conversation is closed.")).to_be_visible(timeout=20000)
            # SCRUM-241: the customer screen shows the close from the Closed event, before anything is sent.
            expect(buyer_page.locator(".chat-status")).to_contain_text("closed", timeout=20000)
            expect(buyer_page.get_by_role("button", name="Start a new conversation")).to_be_visible()
            expect(buyer_page.locator(".chat-form textarea")).to_have_count(0)
            offline.reload()
            offline.locator(".chat-launcher").click()
            expect(offline.locator(".chat-status")).to_contain_text("closed", timeout=20000)
            expect(offline.locator(".chat-body", has_text="C3 a clip")).to_be_visible()
            expect(offline.locator(".chat-form textarea")).to_have_count(0)
            expect(offline.get_by_role("button", name="Start a new conversation")).to_be_visible()
            assert offline.evaluate("sessionStorage.getItem('siesta.support-chat')") is None
            offline.close()
            print("PASS: a missed close is restored read-only before sending")
            assert "409" in hub(buyer_page, "Send", buyer_chat, "after close").get("error", "")
            token = contexts["buyer"].request.get(url + "/api/auth/csrf").json()["token"]
            late = contexts["buyer"].request.post(url + f"/api/chat/conversations/{buyer_chat}/attachments", headers={"X-CSRF-TOKEN": token},
                                                  multipart={"file": {"name": "late.pdf", "mimeType": "application/pdf", "buffer": PDF}})
            assert late.status == 409, late.status
            assert hub(buyer_page, "Claim", buyer_chat).get("error")
            assert len(history(win_page, buyer_chat)) == len(expected) + 1, "A message was stored after the close."
            assert "result" in hub(win_page, "CustomerContext", buyer_chat), "The assigned agent lost the context of a closed chat."
            print("PASS: a closed conversation stays readable for its agent and rejects sending, uploading and claiming")

            # 9. A signed-out customer cannot read the conversation any more, and a new chat starts empty.
            assert post("buyer", "/api/auth/logout").status in (200, 204)
            signed_out = page_of("buyer", "/")
            reading_denied(signed_out, buyer_chat, "the signed-out customer")
            fresh = start_chat(signed_out)
            assert fresh not in (buyer_chat, guest_chat)
            expect(signed_out.locator(".chat-body", has_text="C1 hello")).to_have_count(0)
            print("PASS: after sign-out the old conversation is unreadable and a new conversation starts empty")

            # 10. Phone width and keyboard only, on a fresh guest.
            phone = browser.new_context(viewport={"width": 375, "height": 812})
            phone.add_init_script(HUB_CLIENT)
            mobile = phone.new_page()
            mobile.on("pageerror", lambda error: errors.append(str(error)))
            mobile.goto(url + "/")
            mobile.locator(".chat-launcher").focus()
            with mobile.expect_response(lambda r: r.url.endswith("/api/chat/conversations") and r.request.method == "POST") as started:
                mobile.keyboard.press("Enter")
            phone_chat = started.value.json()["id"]
            expect(mobile.get_by_role("dialog", name="Customer support")).to_be_visible(timeout=20000)
            box = mobile.locator(".chat-panel").bounding_box()
            assert box["x"] >= 0 and box["x"] + box["width"] <= 375, box
            assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth")
            mobile.locator(".chat-form textarea").focus()
            mobile.keyboard.type("M1 typed with the keyboard")
            mobile.keyboard.press("Enter")
            expect(mobile.locator(".chat-body", has_text="M1 typed with the keyboard")).to_be_visible(timeout=20000)
            # SCRUM-242: after a send the field has the focus again, so Escape closes the panel without a click.
            expect(mobile.locator(".chat-form textarea")).to_be_focused(timeout=20000)
            mobile.keyboard.press("Escape")
            expect(mobile.get_by_role("dialog", name="Customer support")).to_have_count(0)
            expect(mobile.locator(".chat-launcher")).to_be_focused()  # closing returns the focus to the launcher

            # SCRUM-254: at the end of the page the launcher covers nothing; the phone can choose a file; and the chat
            # opened again on another page still shows what was said before.
            mobile.evaluate("window.scrollTo(0, document.body.scrollHeight)")
            launcher_box = mobile.locator(".chat-launcher").bounding_box()
            for part in mobile.locator(".site-footer a, .site-footer p").all():
                covered = part.bounding_box()
                assert (launcher_box["x"] + launcher_box["width"] <= covered["x"] or covered["x"] + covered["width"] <= launcher_box["x"]
                        or launcher_box["y"] + launcher_box["height"] <= covered["y"] or covered["y"] + covered["height"] <= launcher_box["y"]), \
                    "The chat launcher covers footer content at 375px."
            mobile.locator(".site-footer a", has_text="Products").click()
            expect(mobile).to_have_url(url + "/products")
            mobile.locator(".chat-launcher").click()
            expect(mobile.locator(".chat-body", has_text="M1 typed with the keyboard")).to_be_visible(timeout=20000)
            mobile.locator(".chat-file-input").set_input_files(files=[{"name": "phone.png", "mimeType": "image/png", "buffer": PNG}])
            expect(mobile.locator(".chat-file-name")).to_contain_text("phone.png")
            expect(mobile.locator(".chat-form button[type=submit]")).to_be_enabled()  # a file alone can be sent (not sent here: the agent screen below counts the messages)
            assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth")
            mobile.keyboard.press("Escape")
            expect(mobile.locator(".chat-launcher")).to_be_focused()
            agent_phone = browser.new_context(viewport={"width": 375, "height": 812})
            agent_phone.add_init_script(HUB_CLIENT)
            token = agent_phone.request.get(url + "/api/auth/csrf").json()["token"]
            assert agent_phone.request.post(url + "/api/auth/login", data={"email": emails["agent1"], "password": password},
                                            headers={"X-CSRF-TOKEN": token}).status == 200
            support_phone = agent_phone.new_page()
            support_phone.goto(url + "/support")
            expect(support_phone.get_by_role("heading", name="Waiting")).to_be_visible(timeout=20000)
            assert support_phone.evaluate("document.documentElement.scrollWidth <= innerWidth"), "The agent workspace scrolls sideways at 375px."
            print("PASS: the chat opens, sends and closes with the keyboard at 375px without sideways scrolling, and so does the agent workspace")

            # 11. The agent's own screen (SCRUM-248), with the three chats that are still open.
            def sender(page, chat):
                def send(text):
                    result = hub(page, "Send", chat, text)
                    assert "result" in result, result
                return send

            def lose_claim(chat):
                assert "result" in hub(lose_page, "Claim", chat)

            verify_agent_screen(url, contexts[win_who], lambda target, *args: hub(win_page, target, *args), {
                guest_chat: sender(guest_page, guest_chat), fresh: sender(signed_out, fresh), phone_chat: sender(mobile, phone_chat),
            }, lose_claim, errors)

            assert not errors, errors
        finally:
            browser.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:5200")
    parser.add_argument("--operator-assembly", required=True)
    parser.add_argument("--browser-executable")
    parser.add_argument("--disposable-database", action="store_true", required=True,
                        help="confirm that the server uses a throwaway database: the check leaves accounts and chats and closes every waiting chat")
    args = parser.parse_args()
    verify(args.url, args.operator_assembly, args.browser_executable)


if __name__ == "__main__":
    main()
