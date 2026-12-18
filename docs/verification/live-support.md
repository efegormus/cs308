# Live support with a guest, a customer and two agents (SCRUM-240)

Requirements 13 and 18. `scripts/verify_support_browser.py` runs in the CI job `Browser end-to-end`, after the returns check,
against the isolated MySQL of that job and a temporary private attachment folder. It registers its own accounts (two
customers and two support agents, the roles set through the operator command), writes real conversations and files, and
must never be pointed at the demonstration database.

```sh
python3 scripts/verify_support_browser.py --url http://127.0.0.1:5200 --operator-assembly /path/to/published/OnlineStore.dll
```

The agent pages and the customer widgets are driven through the real screens. Calls that the screens do not offer (a lost
race, a forbidden read) use a small SignalR client in the same browser page, so they carry the same cookies and origin.

## What one run checks

| Step | Checked |
| --- | --- |
| Waiting queue | Both agent pages are open and connected when a guest and a customer start chats; both queues show a Claim button for each chat without a reload, and the guest sees "Waiting for a support agent". |
| Race | Both agents claim one customer conversation at once. Exactly one claim succeeds, the other gets 409. The losing agent and another customer cannot read History or CustomerContext and cannot Send. |
| Live text | The guest and the claiming agent (through the Claim button) and the customer and the agent exchange messages in both directions. |
| Attachments | A PDF and an MP4 from the customer and a PNG from the agent. Both participants download the exact bytes; the other agent, another customer and a guest get 404. |
| Order and reload | History lists the five messages in the order sent with their senders and file names, with no repeated id. After reloading both screens the same order shows once each, and a message sent while the agent was offline appears after the agent reloads. |
| Context | The assigned agent sees the customer's name, email, cart, order with delivery status and wishlist. The data holds no tax ID, address or password field. A guest chat shows "Guest: no account, cart or order history." and an empty context; a customer and a guest cannot ask for the agent context. |
| Closing | The agent closes the chat. The agent can still read the history and the context. Sending, uploading (409) and claiming are refused and nothing is stored after the close. |
| Sign-out | After the customer signs out the old conversation cannot be read, and a new chat starts empty. |
| Phone and keyboard | At 375 px the chat opens from the launcher with Enter, sends with Enter and closes with Escape, the panel stays inside the screen and neither the page nor the agent workspace scrolls sideways. |

## Defects found

- SCRUM-241: the customer chat ignores the `Closed` event and only learns that the chat ended after a refused send.
- SCRUM-242: the message field does not get the focus back after a send, so Escape does nothing for a keyboard user.

The script pins both behaviours with a comment; change those lines when the defects are fixed.

## Covered elsewhere

`SupportChatContractTests`, `SupportChatMySqlTests` (a race on the real database), `SupportChatHubMySqlTests` (a real WebSocket),
`SupportChatCloseMySqlTests`, `ChatAttachmentMySqlTests` and `ChatUploadTests` cover the same rules at API level, including
revoked accounts, Range requests and rejected file types.

## Not covered

- A login that expires on its own while a socket is open. The server closes the socket on expiry (`CloseOnAuthenticationExpiration`),
  but expiry cannot be forced through the HTTP API; sign-out is checked instead.
- Mobile checks beyond one 375 px width, and screen reader use.
- Several attachments in one message (the contract allows one file per message).
