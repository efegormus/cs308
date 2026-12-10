import test from "node:test";
import assert from "node:assert/strict";
import {
  NETWORK_ERROR, REGISTER_FIELDS, SESSION_ENDED_MESSAGE, fetchCurrentAccount, isLoginPath, loginErrorMessage, loginHref, parseAccount, parseRetryAfter,
  registerFieldErrors, registerHref, runHooks, safeReturnUrl, validateConfirmPassword, validateEmail,
  validateHomeAddress, validateName, validateNewPassword, validatePassword, validateRegisterEmail,
  validateRegistration, validateTaxId
} from "./auth-utils.js";

test("safeReturnUrl keeps same-site paths exactly as given", () => {
  for (const path of ["/", "/products.html", "/products.html#category-3", "/product.html?id=7",
    "/product.html?id=7&from=a%2Fb#top", "/a/b/c", "/@user", "/" + "a".repeat(2047)]) {
    assert.equal(safeReturnUrl(path), path);
  }
});

test("safeReturnUrl rejects other sites and schemes", () => {
  for (const value of ["//evil.com", "///evil.com", "https://evil.com", "http://evil.com/a", "HTTPS://evil.com",
    "javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x", "evil.com", "products.html", "./a", "../a",
    " /products.html"]) {
    assert.equal(safeReturnUrl(value), "/", value);
  }
});

test("safeReturnUrl rejects backslashes", () => {
  for (const value of ["/\\evil.com", "\\\\evil.com", "\\/evil.com", "/a\\b", "/a?x=\\"]) {
    assert.equal(safeReturnUrl(value), "/", value);
  }
});

test("safeReturnUrl rejects control characters, which browsers strip from URLs", () => {
  for (const value of ["/\t/evil.com", "/\n/evil.com", "/\r/evil.com", "/a\u0000b", "/a\u007fb", "/a\u0085b", "/a?x=\n"]) {
    assert.equal(safeReturnUrl(value), "/", JSON.stringify(value));
  }
});

test("safeReturnUrl rejects encoded variants in the path", () => {
  for (const value of ["/%2F%2Fevil.com", "/%2f/evil.com", "/%5Cevil.com", "/%5cevil.com", "/%09/evil.com", "/%0A/evil.com",
    "/%00", "/%7F", "/%252F/evil.com", "/%2e%2e//evil.com", "/%2E%2E/%2E%2E/evil"]) {
    assert.equal(safeReturnUrl(value), "/", value);
  }
});

test("safeReturnUrl rejects paths that normalize to another host form", () => {
  for (const value of ["/..//evil.com", "/.//evil.com", "/a/..//evil.com"]) {
    assert.equal(safeReturnUrl(value), "/", value);
  }
});

test("safeReturnUrl rejects a percent-decoded query value once it is decoded", () => {
  // URLSearchParams.get decodes once, so these are what reach safeReturnUrl.
  const decoded = new URLSearchParams("returnUrl=%2F%2Fevil.com").get("returnUrl");
  assert.equal(safeReturnUrl(decoded), "/");
  const doubleEncoded = new URLSearchParams("returnUrl=%252F%252Fevil.com").get("returnUrl");
  assert.equal(safeReturnUrl(doubleEncoded), "/");
});

test("safeReturnUrl handles empty, missing and too long values", () => {
  for (const value of ["", null, undefined, 42, {}, [], "/" + "a".repeat(2048)]) {
    assert.equal(safeReturnUrl(value), "/");
  }
});

test("safeReturnUrl never returns to the login page, which would redirect forever", () => {
  for (const value of ["/login", "/LOGIN", "/Login", "/login?returnUrl=/", "/login#x", "/a/../login", "/./login"]) {
    assert.equal(safeReturnUrl(value), "/", value);
  }
});

test("isLoginPath matches only the login page", () => {
  assert.equal(isLoginPath("/login"), true);
  assert.equal(isLoginPath("/Login"), true);
  assert.equal(isLoginPath("/login.html"), false); // The old page was removed in SCRUM-133.
  assert.equal(isLoginPath("/products"), false);
  assert.equal(isLoginPath("/"), false);
});

test("loginHref carries the current path, query and hash, URL-encoded", () => {
  assert.equal(loginHref({ pathname: "/" }), "/login?returnUrl=%2F");
  assert.equal(loginHref({ pathname: "/products.html", hash: "#category-3" }),
    "/login?returnUrl=%2Fproducts.html%23category-3");
  assert.equal(loginHref({ pathname: "/product.html", search: "?id=7&a=b" }),
    "/login?returnUrl=%2Fproduct.html%3Fid%3D7%26a%3Db");
});

test("loginHref on the login page keeps its query and never nests itself", () => {
  assert.equal(loginHref({ pathname: "/login" }), "/login");
  assert.equal(loginHref({ pathname: "/login", search: "?returnUrl=%2Fcart.html" }), "/login?returnUrl=%2Fcart.html");
});

test("registerHref passes on only a safe returnUrl", () => {
  assert.equal(registerHref("/products.html#category-3"), "/register?returnUrl=%2Fproducts.html%23category-3");
  assert.equal(registerHref("/"), "/register");
  assert.equal(registerHref(null), "/register");
  assert.equal(registerHref("//evil.com"), "/register");
});

test("validateEmail messages", () => {
  for (const value of ["", "   ", null, undefined]) assert.equal(validateEmail(value), "Enter your email address.");
  for (const value of ["nope", "a@", "@b.com", "a b@c.com", "a@b@c.com", "a@b c.com", '"a b@c.com', '""@c.com', '"a"b@c.com']) {
    assert.equal(validateEmail(value), "Enter a valid email address.", value);
  }
  for (const value of ["a@b.com", "  a@b.com  ", "first.last+tag@example.co.uk", "user@localhost", '"first last"@example.com']) {
    assert.equal(validateEmail(value), "", value);
  }
});

test("validatePassword only rejects an empty value and does not reveal the policy", () => {
  assert.equal(validatePassword(""), "Enter your password.");
  assert.equal(validatePassword(null), "Enter your password.");
  assert.equal(validatePassword("x"), "");
  assert.equal(validatePassword("   "), "");
});

test("validateName is required and limited to 100 characters after trimming", () => {
  for (const value of ["", "   ", null, undefined]) assert.equal(validateName(value), "Enter your full name.");
  assert.equal(validateName("Ada Lovelace"), "");
  assert.equal(validateName("a".repeat(100)), "");
  assert.equal(validateName(`  ${"a".repeat(100)}  `), "");
  assert.equal(validateName("a".repeat(101)), "Use at most 100 characters.");
});

test("validateRegisterEmail adds the 254 character limit to validateEmail", () => {
  assert.equal(validateRegisterEmail(""), "Enter your email address.");
  assert.equal(validateRegisterEmail(null), "Enter your email address.");
  assert.equal(validateRegisterEmail("nope"), "Enter a valid email address.");
  // A new account needs a dot in the domain (SCRUM-203); logging in with an older address like this stays possible.
  for (const value of ["user@localhost", "a@b", "a@b.", "a@.com", "a@b..com"]) {
    assert.equal(validateRegisterEmail(value), "Enter a valid email address.", value);
  }
  assert.equal(validateEmail("user@localhost"), "");
  assert.equal(validateRegisterEmail("first.last+tag@example.co.uk"), "");
  const longest = `${"a".repeat(242)}@example.com`;
  assert.equal(longest.length, 254);
  assert.equal(validateRegisterEmail(longest), "");
  assert.equal(validateRegisterEmail(`  ${longest}  `), "");
  assert.equal(validateRegisterEmail(`a${longest}`), "Use at most 254 characters.");
});

test("validateNewPassword uses the backend's 12 to 128 rule and does not trim", () => {
  const message = "Use a password between 12 and 128 characters.";
  for (const value of ["", null, undefined, "a".repeat(11), "a".repeat(129)]) {
    assert.equal(validateNewPassword(value), message, String(value));
  }
  assert.equal(validateNewPassword("a".repeat(12)), "");
  assert.equal(validateNewPassword("a".repeat(128)), "");
  assert.equal(validateNewPassword(" ".repeat(12)), "");
});

test("validateConfirmPassword needs an exact match", () => {
  assert.equal(validateConfirmPassword("a-long-password", ""), "Confirm your password.");
  assert.equal(validateConfirmPassword("a-long-password", null), "Confirm your password.");
  assert.equal(validateConfirmPassword("a-long-password", "A-long-password"), "Passwords do not match.");
  assert.equal(validateConfirmPassword("a-long-password", "a-long-password "), "Passwords do not match.");
  assert.equal(validateConfirmPassword("a-long-password", "a-long-password"), "");
});

test("validateTaxId accepts numbers with correct check digits", () => {
  for (const value of ["10000000146", "  10000000146  "]) assert.equal(validateTaxId(value), "", value);
});

test("validateTaxId handles a tenth digit formula with a negative result", () => {
  // odd = 1 and even = 36, so odd * 7 - even is -29. The tenth digit is 1, not -9.
  assert.equal(validateTaxId("19090909018"), "");
});

test("validateTaxId rejects anything else", () => {
  for (const value of ["", "   ", null, undefined]) assert.equal(validateTaxId(value), "Enter your tax ID.");
  const invalid = "Enter a valid 11-digit TC kimlik number.";
  for (const value of [
    "1000000014", "100000001460", "1000000014a", "1000 0000146", "TAX-123",
    "00000000000", // The first digit is 0.
    "01000000146",
    "10000000147", // Only the eleventh digit is wrong.
    "10000000157", // Only the tenth digit is wrong: the eleventh is correct for this tenth digit.
    "١٠٠٠٠٠٠٠١٤٦" // The right digits in another script.
  ]) {
    assert.equal(validateTaxId(value), invalid, value);
  }
});

test("validateHomeAddress is required and limited to 1000 characters after trimming", () => {
  for (const value of ["", "  \n ", null, undefined]) assert.equal(validateHomeAddress(value), "Enter your home address.");
  assert.equal(validateHomeAddress("10 Example Street\nIstanbul"), "");
  assert.equal(validateHomeAddress("a".repeat(1000)), "");
  assert.equal(validateHomeAddress(` ${"a".repeat(1000)} `), "");
  assert.equal(validateHomeAddress("a".repeat(1001)), "Use at most 1000 characters.");
});

test("validateRegistration gives one message per form field", () => {
  const valid = {
    name: "Ada", email: "ada@example.com", password: "a-long-password", confirmPassword: "a-long-password",
    taxId: "10000000146", homeAddress: "10 Example Street"
  };
  const clean = validateRegistration(valid);
  assert.deepEqual(Object.keys(clean), REGISTER_FIELDS);
  assert.ok(Object.values(clean).every(message => message === ""));

  assert.deepEqual(validateRegistration({ ...valid, password: "short", confirmPassword: "other" }), {
    ...clean,
    password: "Use a password between 12 and 128 characters.",
    confirmPassword: "Passwords do not match."
  });
  const empty = validateRegistration({});
  assert.ok(Object.values(empty).every(message => message !== ""));
});

test("registerFieldErrors reads the first message of each known field", () => {
  assert.deepEqual(registerFieldErrors({
    errors: {
      name: ["This field is required."],
      email: ["Enter a valid email address without a display name.", "Second message."],
      taxId: ["Use at most 64 characters."],
      homeAddress: ["This field is required."],
      password: ["Use a password between 12 and 128 characters."],
      role: ["A field the form does not have."]
    }
  }), {
    name: "This field is required.",
    email: "Enter a valid email address without a display name.",
    taxId: "Use at most 64 characters.",
    homeAddress: "This field is required.",
    password: "Use a password between 12 and 128 characters."
  });
});

test("registerFieldErrors gives nothing for a CSRF failure or a bad shape", () => {
  for (const value of [null, undefined, "x", {}, { title: "A valid anti-forgery token is required." },
    { errors: null }, { errors: { email: "not an array" } }, { errors: { email: [] } }, { errors: { email: [42] } }]) {
    assert.deepEqual(registerFieldErrors(value), {});
  }
});

test("loginErrorMessage maps each status to its message", () => {
  assert.equal(loginErrorMessage(400), "Something went wrong. Please try again.");
  assert.equal(loginErrorMessage(401), "Invalid email or password.");
  assert.equal(loginErrorMessage(429), "Too many attempts. Please wait a minute and try again.");
  assert.equal(loginErrorMessage(503), "Service is temporarily unavailable. Please try again.");
  for (const status of [404, 500, 418, undefined]) {
    assert.equal(loginErrorMessage(status), "Something went wrong. Please try again.");
  }
  assert.equal(NETWORK_ERROR, "Could not reach the server. Check your connection and try again.");
});

test("parseRetryAfter uses the number when valid and 60 otherwise", () => {
  assert.equal(parseRetryAfter("30"), 30);
  assert.equal(parseRetryAfter(" 5 "), 5);
  assert.equal(parseRetryAfter(45), 45);
  assert.equal(parseRetryAfter("86400"), 3600);
  for (const value of [null, undefined, "", "0", "-5", "1.5", "abc", "10s", "Wed, 21 Oct 2026 07:28:00 GMT"]) {
    assert.equal(parseRetryAfter(value), 60, String(value));
  }
});

// SCRUM-192: the session check of an anonymous visitor reports nothing; a real failure is reported once.
const answer = (status, body) => async () => ({ status, ok: status >= 200 && status < 300, json: async () => body });
const checked = async fetchImpl => {
  const reports = [];
  const account = await fetchCurrentAccount({ fetchImpl, report: (...details) => reports.push(details) });
  return { account, reports };
};

test("the session check treats 200 with null as nobody logged in and reports nothing", async () => {
  assert.deepEqual(await checked(answer(200, null)), { account: null, reports: [] });
});

test("the session check also treats a 401 from an older server as nobody logged in and reports nothing", async () => {
  assert.deepEqual(await checked(answer(401, null)), { account: null, reports: [] });
});

test("the session check returns the account of a logged-in visitor and asks for JSON", async () => {
  let request;
  const found = await checked(async (url, options) => {
    request = { url, accept: options.headers.Accept };
    return answer(200, { id: 7, name: "Ada", email: "ada@example.com", role: "Customer", roles: ["Customer"] })();
  });
  assert.deepEqual(found, { account: { id: 7, name: "Ada", email: "ada@example.com", role: "Customer" }, reports: [] });
  assert.deepEqual(request, { url: "/api/auth/me", accept: "application/json" });
});

test("the session check reports a server error or a network failure and treats the visitor as logged out", async () => {
  const server = await checked(answer(500, null));
  assert.equal(server.account, null);
  assert.deepEqual(server.reports, [["Session check failed: HTTP 500"]]);
  const failure = new TypeError("Failed to fetch");
  const network = await checked(async () => { throw failure; });
  assert.equal(network.account, null);
  assert.deepEqual(network.reports, [["Session check failed:", failure]]);
});

test("parseAccount keeps only the public fields and rejects bad shapes", () => {
  assert.deepEqual(parseAccount({ id: 1, name: "A", email: "a@b.com", role: "Customer", extra: "x" }),
    { id: 1, name: "A", email: "a@b.com", role: "Customer" });
  for (const value of [null, undefined, {}, [], "x", { id: "1", name: "A", email: "a@b.com", role: "Customer" },
    { id: 1, email: "a@b.com", role: "Customer" }]) {
    assert.equal(parseAccount(value), null);
  }
});

test("runHooks passes the account to every hook and waits for them", async () => {
  const seen = [];
  await runHooks([
    account => { seen.push(["sync", account.id]); },
    async account => {
      await new Promise(resolve => setTimeout(resolve, 10));
      seen.push(["async", account.id]);
    }
  ], { id: 7 }, 1000);
  assert.deepEqual(seen.sort(), [["async", 7], ["sync", 7]]);
});

test("runHooks is not blocked by a hook that throws or rejects", async t => {
  t.mock.method(console, "warn", () => {});
  let finished = false;
  await runHooks([
    () => { throw new Error("sync failure"); },
    () => Promise.reject(new Error("async failure")),
    () => { finished = true; }
  ], {}, 1000);
  assert.equal(finished, true);
  assert.equal(console.warn.mock.callCount(), 2);
});

test("runHooks stops waiting for a slow hook at the time limit", async () => {
  const started = Date.now();
  let release;
  const never = new Promise(resolve => { release = resolve; });
  await runHooks([() => never], {}, 30);
  assert.ok(Date.now() - started < 1000);
  release();
});

test("runHooks finishes straight away with no hooks", async () => {
  const started = Date.now();
  await runHooks([], {}, 5000);
  assert.ok(Date.now() - started < 1000);
});

// SCRUM-220: the login page says why the visitor is there when the session ended.
test("the login page's session ended message is one calm sentence that asks for a new login", () => {
  assert.equal(SESSION_ENDED_MESSAGE, "Your session ended. Please log in again.");
});
