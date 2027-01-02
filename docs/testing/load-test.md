# Load check of checkout and live support (requirement 18)

`scripts/load_test.py` drives 64 virtual users against a local server: 36 guests browsing and searching, 16 customers
buying (with replayed checkouts and some cancellations), 8 chat customers and 4 support agents. It complements the
[transaction race tests](concurrency.md) and is not a production capacity claim.

## Demo target (fixed before the run)

No 5xx, no timeout or connection error, every invariant holds, and p95 of checkout under 2 s.

## Run it

Use a **new, empty database**: the script creates accounts, orders and chats and changes the stock of three products.
Never point it at the shared demonstration data. With the settings of [local-development.md](../development/local-development.md)
in the environment:

```sh
dotnet ef database update --project OnlineStore
dotnet run --project OnlineStore --no-launch-profile -- --seed-demo
dotnet publish OnlineStore -c Release -o /tmp/load-app
(cd /tmp/load-app && ASPNETCORE_URLS=http://127.0.0.1:5200 dotnet OnlineStore.dll) &
pip install -r scripts/requirements-load.txt
python3 scripts/load_test.py --operator-assembly /tmp/load-app/OnlineStore.dll --duration 60 --disposable-database
```

Run it on Linux or WSL: each virtual user uses its own `127.x.y.z` address, so the per-address rate limits apply to
each user as they would to separate customers. The exit code is 1 when there is a problem.

**Cleanup:** stop the server, drop the database, and delete `/tmp/load-app` with its `App_Data` folder.

## Policy

Each request has a 15 s timeout and nothing is retried. 409 (sold out, chat already claimed) is an expected refusal.
429 would be throttling and is counted apart. Any other unexpected status, including every 5xx, is a problem.

Checked afterwards through the API: stock left equals stock set minus units sold and not cancelled; each customer's
order history equals the receipts received (no duplicate from a replay); cancelled orders, and only those, show as
refunded; no invoice is shared by two orders; each chat's history holds exactly the acknowledged messages.

## Result of 25 December 2026

Linux container with 2 CPU cores and 7 GB, server, MySQL 8.0.46 and load script on the same machine, Release build,
Development settings, `Email:Transport=Local`. Code: `main` at `3ac65f6`. 61 s, 18,996 requests, 105 orders (30
cancelled), 8 chats with 938 messages.

| Operation | Count | p50 ms | p95 ms |
|---|---:|---:|---:|
| list products | 3465 | 7 | 21 |
| search | 3465 | 6 | 18 |
| product detail | 3468 | 2 | 8 |
| add to cart (107 ok, 1431 sold out) | 1538 | 3 | 20 |
| quote | 108 | 14 | 49 |
| checkout | 106 | 96 | 577 |
| chat send | 995 | 6 | 23 |
| chat claim (9 won, 18 lost) | 27 | 13 | 92 |
| all, including read-back | 19144 | 4 | 17 |

5xx 0, 429 0, problems 0: the target was met. No defect was found, so none was filed.

Limits: one short run on one machine, no real SMTP, no attachments, and most add-to-cart calls hit sold-out products
because the three contested products hold 25 units each.
