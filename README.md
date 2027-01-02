# Siesta

An electronics store built for **Sabancı University CS 308**. Customers can shop as guests, sign in to check out, track deliveries, review purchases and request returns. Store staff manage inventory, pricing and customer conversations in the same application.

[Run locally](docs/development/local-development.md) · [Prepare the final demo](docs/final-demo/setup.md) · [Browse the docs](docs/README.md) · [Contribute](CONTRIBUTING.md)

## Run locally

Use **.NET 8**, **Node.js 22.22+** with npm, **Python 3.9+** and **Docker Compose v2**. Run the following from the repository root for a fresh, isolated development store. Compose starts MySQL 8.4.13 on local port 3306.

**Already using MySQL?** Follow the [existing server instructions](docs/development/local-development.md#existing-mysql-route). The Compose launcher supplies its own credentials and overrides ASP.NET User Secrets.

```sh
python3 scripts/dev.py init
python3 scripts/init_data_keys.py
python3 scripts/dev.py database
dotnet restore cs308.sln
python3 scripts/dev.py migrate
python3 scripts/dev.py seed-demo
python3 scripts/dev.py frontend-build
python3 scripts/dev.py run
```

Open [localhost:5200](http://localhost:5200). In a second terminal, run `python3 scripts/dev.py check` to verify that the catalog API can read MySQL. Stop the app with Ctrl+C and stop MySQL with `python3 scripts/dev.py stop`. The database volume persists.

The [demo seed](docs/development/demo-data.md) creates five accounts across four roles. Find the generated passwords in `.local/db-redesign/demo-accounts.json`. Keep that file and the database keys private. Checkout uses mock payments. See [invoice delivery](docs/api/invoices.md) for email configuration.

## Explore the store

| Role | Start here | Try this |
| --- | --- | --- |
| Customer | [Products](http://localhost:5200/products) · [My orders](http://localhost:5200/orders) | Add a product as a guest, sign in, check out and open the invoice. |
| Product manager | [Deliveries](http://localhost:5200/manage/deliveries) | Advance an order to Delivered, then moderate a customer comment. |
| Sales manager | [Overview](http://localhost:5200/manage) | Set a discount, approve a return and compare revenue with profit. |
| Support agent | [Support](http://localhost:5200/support) | Claim a chat and check the customer's cart and delivery status. |

Use separate browser profiles to demonstrate multiple roles at once. Tabs in a single profile share the session cookie.

## Code and data

React and Vite build the storefront. ASP.NET Core serves the app and API on one origin, uses SignalR for live support and persists data in MySQL through EF Core.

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
