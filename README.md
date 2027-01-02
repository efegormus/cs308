# Siesta

[![CI](https://github.com/efegormus/cs308/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/efegormus/cs308/actions/workflows/ci.yml)

An electronics store built for Sabancı University CS 308. Browse products as a guest, sign in to keep your cart and place a simulated order. Follow the same purchase through invoicing, delivery, reviews and returns.

[Quick start](#run-locally) · [Store features](#explore-the-store) · [Architecture](#architecture) · [Documentation](docs/README.md) · [Contributing](CONTRIBUTING.md)

![Siesta storefront with the category menu, product search and live support](docs/assets/storefront.jpg)

## Run locally

Use **.NET 8**, **Node.js 22.22+** with npm, **Python 3.9+** and **Docker Compose v2**. Run the following from the repository root for a fresh, isolated development store. Compose starts MySQL 8.4.13 on local port 3306.

If you already have a local store, [check its private files](docs/database/local-setup.md#existing-installations) before running setup.

**Already using MySQL?** Follow the [existing server instructions](docs/development/local-development.md#existing-mysql-route). The Compose launcher supplies its own credentials and overrides ASP.NET User Secrets.

```sh
python3 scripts/dev.py setup
python3 scripts/dev.py run
```

Open [localhost:5200](http://localhost:5200). In a second terminal, run `python3 scripts/dev.py check` to verify that the catalog API can read MySQL. Stop the app with Ctrl+C and stop MySQL with `python3 scripts/dev.py stop`. The database volume persists.

The [demo seed](docs/development/demo-data.md) creates five accounts across four roles. Find the generated passwords in `.local/db/demo-accounts.json`. Keep credentials and keys private. Checkout uses mock payments. See [invoice delivery](docs/api/invoices.md) for email configuration.

## Explore the store

Search by name or description, compare prices and stock, and save products for discount notifications.

<details>
<summary>View the product catalog</summary>

![Catalog with category and brand filters, prices in Turkish lira, stock and cart controls](docs/assets/catalog.jpg)

</details>

| Role | Start here | Try this |
| --- | --- | --- |
| Customer | [Products](http://localhost:5200/products) · [My orders](http://localhost:5200/orders) | Add a product as a guest, sign in, check out and open the invoice. |
| Product manager | [Deliveries](http://localhost:5200/manage/deliveries) | Advance an order to Delivered, then moderate a customer comment. |
| Sales manager | [Overview](http://localhost:5200/manage) | Set a discount, approve a return and compare revenue with profit. |
| Support agent | [Support](http://localhost:5200/support) | Claim a chat and check the customer's cart and delivery status. |

Use separate browser profiles to demonstrate multiple roles at once. Tabs in a single profile share the session cookie.

For a repeatable walkthrough, use the [isolated demo setup](docs/final-demo/setup.md) and [feature checklist](docs/final-demo/evidence.md).

## Architecture

ASP.NET Core serves the React build and the API from the same origin. The checkout transaction records the purchase and inventory changes. A background worker delivers queued emails, so a retry does not charge the customer again.

```mermaid
flowchart LR
    Web["React 19 · Vite"] -->|HTTP| App["ASP.NET Core 8"]
    Web <-->|SignalR| App
    App -->|EF Core| DB[("MySQL 8")]
    App --> Files["Private PDFs and chat files"]
    Mail["Email worker"] -->|Read outbox| DB
    Mail -->|Read invoices| Files
    Mail --> Delivery["Local mailbox or SMTP"]
```

See the [order lifecycle](docs/architecture/order-lifecycle.md), [database guide](docs/database/README.md) and [support protocol](docs/api/support-chat.md).

## Code and data

Siesta is the storefront name. The .NET projects use the `OnlineStore` namespace and `cs308.sln` is the course solution.

| Directory | Contents |
| --- | --- |
| [frontend](frontend/README.md) | React routes, components, styles, assets and unit tests |
| [OnlineStore](OnlineStore/) | ASP.NET Core entry point, feature services, models and [EF migrations](OnlineStore/Data/Migrations/) |
| [OnlineStore.Tests](OnlineStore.Tests/) | xUnit tests, including integration tests against disposable MySQL |
| [SeedData](SeedData/) | Catalog fixtures and product metadata |
| [scripts](scripts/README.md) | Local setup, browser checks and release tools |
| [docs](docs/README.md) | Setup, API contracts, [ER diagrams](docs/database/er-diagrams.md), [course requirements](docs/final-demo/requirements.md) and verification |
| [.github](.github/workflows/ci.yml) | Build, test and security checks |

## Test locally

After setup, run the quick checks from the root.

```sh
dotnet test cs308.sln
npm --prefix frontend test
python3 -I -m unittest discover -s scripts -p 'test_*.py'
```

Real MySQL tests skip when `ONLINESTORE_TEST_MYSQL` is unset. They delete rows, so use a [dedicated test database](docs/development/local-development.md#real-mysql-integration-tests). The [CI guide](docs/testing/ci.md) covers browser tests, SMTP checks and the published build.
