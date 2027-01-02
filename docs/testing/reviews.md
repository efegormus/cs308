# Delivered-only ratings and moderated comments

`scripts/verify_reviews_browser.py` checks requirement 5 against a disposable server with nothing mocked. It registers
three customers and one account each for the product manager, sales manager and support agent, buys real seeded stock and
moves each order through the product manager's delivery API. Run it with the published app, like the other browser checks:

```sh
python3 scripts/verify_reviews_browser.py --url http://127.0.0.1:5200 --operator-assembly /path/to/published/OnlineStore.dll
```

Never run it against the demonstration database. CI runs it in the `Browser end-to-end` job.

## What it proves

| Step | Checked |
| --- | --- |
| No purchase | A guest gets 401; a customer who never bought gets 403 on a rating and on a comment. The product page shows the delivery note and no form, and the public count does not move. |
| Before delivery | A buyer is refused while the order is Processing and while it is InTransit, by API and on the page. Once Delivered, the form opens. |
| Rating | A star rating submitted on the page is public at once, without moderation. The count, the per-star counts and the average agree with each other and with the number on the page. The same rating sent again adds nothing (200); a different one is refused (409). The popularity order does not change. |
| Pending comment | The author sees "Waiting for approval". A guest and another customer see nothing of it, by page and API. Guests, customers, the sales manager and the support agent cannot list or decide comments and cannot rate. |
| Approval | The product manager approves on `/manage/reviews`. After a reload the public page shows exactly that text, as plain text, with only `id`, `authorName`, `body` and `createdAt` and no email. Approving again is a retry (200); rejecting an approved comment is refused (409). |
| Rejection | A second customer rates 2 and comments; the product manager rejects on the real screen. The text never appears for a guest or another customer, the author sees "Status: Rejected", and the rating stays public. A second comment is refused. Customers see only their own review record. |
| Race | Two opposite decisions sent at the same moment on one comment give one 200 and one 409, and the public page matches the winner. |

## What it does not cover

- Popularity is units sold minus refunds (see the catalog contract), so the check only shows that a rating leaves the order
  alone. It does not re-test the popularity calculation.
- Edited or deleted reviews and an email to the author are not part of this version.
- Mobile layout of these pages is in `verify_purchasing_browser.py` and `verify_responsive_browser.py`; the older admin
  check (`verify_admin_browser.py`) still uses controlled responses for queue paging and error states on purpose.
- The [role checks](../../scripts/verify_roles_browser.py) exercise access across screens.
