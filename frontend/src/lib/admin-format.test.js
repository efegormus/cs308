import test from "node:test";
import assert from "node:assert/strict";
import {
  dayKey, formatAxis, formatDateTime, formatDay, formatMoney, formatRate, formatShortDay, formatTime, formatWeekdayDay, plural, utcDay
} from "./admin-format.js";
import { formatPrice } from "./product-display.js";

const plain = value => value.replace(/\s/g, " ");

test("money is Turkish lira with kuruş and tr-TR grouping, the same as formatPrice (SCRUM-213)", () => {
  assert.equal(plain(formatMoney(1474000)), "₺1.474.000,00");
  assert.equal(plain(formatMoney(1050)), "₺1.050,00");
  assert.equal(plain(formatMoney(29000.4)), "₺29.000,40");
  assert.equal(plain(formatMoney(0)), "₺0,00");
  assert.equal(plain(formatMoney(-57500)), "-₺57.500,00");
  assert.equal(formatMoney(43000.5), formatPrice(43000.5));
});

test("axis values are short: ₺1.5M, ₺500K, ₺0", () => {
  assert.equal(formatAxis(1500000), "₺1.5M");
  assert.equal(formatAxis(1000000), "₺1M");
  assert.equal(formatAxis(1250000), "₺1.25M");
  assert.equal(formatAxis(750000), "₺750K");
  assert.equal(formatAxis(12000000), "₺12M");
  assert.equal(formatAxis(500000), "₺500K");
  assert.equal(formatAxis(2500), "₺2.5K");
  assert.equal(formatAxis(750), "₺750");
  assert.equal(formatAxis(0), "₺0");
  assert.equal(formatAxis(-200000), "-₺200K");
});

test("a rate is written 10% with the sign last, never %10", () => {
  assert.equal(formatRate(0.1), "10%");
  assert.equal(formatRate(0.125), "12.5%");
  assert.equal(formatRate(0.0525), "5.25%");
  assert.equal(formatRate(0.15), "15%");
});

test("dates are day.month.year and times are 24-hour without seconds, in the given time zone (SCRUM-213)", () => {
  const issued = "2026-11-28T16:51:31Z";
  assert.equal(formatDay(issued, "Europe/Istanbul"), "28.11.2026");
  assert.equal(formatTime(issued, "Europe/Istanbul"), "19:51");
  assert.equal(formatDateTime(issued, "Europe/Istanbul"), "28.11.2026 19:51");
  assert.equal(formatShortDay(issued, "UTC"), "28.11");
  assert.equal(dayKey("2026-11-27T22:30:00Z", "Europe/Istanbul"), "2026-11-28");
  assert.equal(dayKey("2026-11-27T22:30:00Z", "UTC"), "2026-11-27");
  assert.equal(formatTime("2026-11-28T21:05:00Z", "Europe/Istanbul"), "00:05");
  assert.equal(formatDay("2026-09-03T10:00:00Z", "UTC"), "03.09.2026");
});

test("the invoice time shown on the page is local time: 18:02 UTC is 21:02 in Istanbul", () => {
  assert.equal(formatDateTime("2026-12-07T18:02:00Z", "Europe/Istanbul"), "07.12.2026 21:02");
});

test("report days are read as UTC days", () => {
  assert.equal(formatWeekdayDay(utcDay("2026-11-27"), "UTC"), "27.11.2026");
  assert.equal(formatShortDay(utcDay("2026-12-04"), "UTC"), "04.12");
});

test("plural adds an s except for one", () => {
  assert.equal(plural(1, "product"), "1 product");
  assert.equal(plural(6, "product"), "6 products");
  assert.equal(plural(0, "invoice"), "0 invoices");
  assert.equal(plural(2, "day"), "2 days");
});
