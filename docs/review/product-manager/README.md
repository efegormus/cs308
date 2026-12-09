# Product manager compact operations — SCRUM-173

On 4 December 2026, Efe selected the compact operations option (workload counters,
aligned tables, status badges and quick actions) over the card-heavy alternative,
before implementation. The existing Siesta colors/type/controls are reused.
There are no backend or API changes. SalesManager keeps its existing layout.

## Validation

- 545 frontend tests passed, including five new workload/action logic cases.
- 42 Python script tests passed; production publish passed.
- The admin browser verifier covers role boundaries, queue paging, approve/reject,
  conflict refresh, sales screens and reduced motion. New delivery cases verify
  409 recovery, no automatic retry/double-submit and terminal action removal.
- Actual MySQL-backed delivery updates were exercised from the compact table;
  invalid catalog submission, navigation and no browser exceptions were checked.
- Overview, Deliveries, Reviews, Low stock, Stock and Catalog were checked at
  1280/480/375px, without horizontal page overflow. Dense mobile tables scroll
  inside the existing table component. Captures use prefers-reduced-motion.
- Screenshots contain isolated synthetic demo data, never real credentials.

## Before / after (1280px)

### Overview

Before:

![Overview before](before/overview.png)

After:

![Overview after](after/overview.png)

### Deliveries

Before:

![Deliveries before](before/deliveries.png)

After:

![Deliveries after](after/deliveries.png)

### Reviews

Before:

![Reviews before](before/reviews.png)

After:

![Reviews after](after/reviews.png)

### Low stock

Before:

![Low stock before](before/low-stock.png)

After:

![Low stock after](after/low-stock.png)

### Stock

Before:

![Stock before](before/stock.png)

After:

![Stock after](after/stock.png)

### Catalog

Before:

![Catalog before](before/catalog.png)

After:

![Catalog after](after/catalog.png)

## Mobile overview

![480px overview](after/overview-480.png)

![375px overview](after/overview-375.png)
