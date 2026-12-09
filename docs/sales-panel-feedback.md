# Sales panel rehearsal fixes (SCRUM-223)

Source: `hata-listesi-ekip.pdf`, sales section F1–F5.

- Submitting invalid invoice dates hides the previous list, summary and pager.
  No request is made for the invalid range; submitting valid dates restores the
  selected range. The pager includes a disabled-on-last-page “Go to the last page”.
- A discount sheet starts with empty Name, Discount, Starts and Ends fields on
  every opening, including after Cancel/Escape. Product selection is retained.
- Preview prices describe the proposed rate alone. If a stronger campaign is
  already running, the product's warning shows its rate and current effective
  price. The server still chooses the best campaign active at checkout; future
  campaign overlap cannot be inferred from the current product snapshot.
- SCRUM-191 already handled a zero comparison base. A nonzero base below 5% of
  the current value now also shows a neutral “No earlier data” badge rather than
  an enormous percentage. Its accessible description says that the prior data
  is too sparse; ordinary comparisons and negative/zero-value handling remain.

Validation: frontend pure-function tests cover the stronger campaign and sparse
base/boundary cases. `scripts/verify_admin_browser.py` checks invalid dates, no
stale totals/request, last-page navigation, the stronger-discount warning and
resetting all four draft fields after Escape. These are controlled UI responses;
server pricing/permission correctness remains covered by the MySQL suite.
