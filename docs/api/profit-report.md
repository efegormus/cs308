# Revenue, cost and profit report

`GET /api/sales/reports/profit?from=...&to=...` (SalesManager role, `Cache-Control: no-store`).

The report reads payments, costs and refunds in a single database snapshot. When the service
opens its own MySQL transaction it uses repeatable read. A purchase committed after the first read
appears in the next report with both its revenue and cost.

`from` and `to` need an explicit UTC offset (`Z` or `+03:00`), `from < to`, and at most 366 days.
Anything else is a 400 validation problem. Anonymous is 401, another role is 403.
The period is half-open `[from, to)`, like `GET /api/sales/dashboard`.

```json
{
  "from": "2026-11-09T00:00:00+00:00", "to": "2026-11-12T00:00:00+00:00", "currencyCode": "TRY",
  "revenue": 200.00, "cost": 120.00, "profit": 80.00,
  "days": [ { "date": "2026-11-09", "revenue": 300.00, "cost": 180.00, "profit": 120.00 } ]
}
```

## Rules

- A day is a UTC day. Every day of the period is listed, with zeros when nothing happened.
- **Revenue** of a day = confirmed payments captured that day minus completed refunds paid that day.
  The total equals `netRevenue` of the sales dashboard for the same period.
- **Cost** of a day = purchase-time cost of the items of the orders paid that day, minus the cost of goods
  given back by refunds paid that day: the returned quantity for a return, the whole order for a cancellation.
- An item's cost is its `UnitCost` snapshot (the product's own cost when it had one). Older orders have no
  snapshot, so the default applies: **50% of the paid price**. Later changes to `Product.Cost` do not change history.
- The product manager may give a product's cost when adding it (docs/api/catalog-management.md). Left empty, the snapshot is
  50% of the price paid, after any discount.
- A refund gives back the price that was paid and the cost of the snapshot, also when the discount is over by then.
- **Profit** = revenue - cost. A day with only refunds is negative.
- Pending and failed refunds and unconfirmed payments are ignored.

## The Overview's period

The Overview's Profit card, chart and table use this endpoint; its other cards use `GET /api/sales/dashboard`. Both are
asked for the same range, and once more for the previous range of the same length (the change badges).

- The period is a chip (`/manage?days=7`, 30 or 90 days up to today) or any two days: `/manage?from=2026-11-09&to=2026-11-11`.
- The two days are **UTC days and both are included**. The example is sent as the half-open range
  `from=2026-11-09T00:00:00.000Z&to=2026-11-12T00:00:00.000Z`. The browser's time zone plays no part.
- The invoice list (docs/api/invoices.md) uses the manager's **local** days instead. In Türkiye (UTC+3) a sale between 00:00
  and 03:00 is on the day before in this report, so the same two dates can give slightly different sales on the two screens.
- A missing, impossible or reversed date, or more than 366 days, is explained at the fields and nothing is requested.
- An answer is only shown under the dates it was asked for. While new dates load, or when they fail, the cards show "—".
- One or two days cannot show a trend, so the screen says so and opens the table instead of the chart.

`scripts/verify_returns_browser.py` compares the API, the cards, the tooltip and the table with numbers worked out by hand
for a sale, a discount, a cancellation, a partial refund after the discount, the 50% default and a cost the product
manager entered.
