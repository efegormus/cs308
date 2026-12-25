# Live support with a guest, a customer and two agents (SCRUM-240, SCRUM-248)

Requirements 13 and 18. `scripts/verify_support_browser.py` runs in the CI job `Browser end-to-end`, after the returns check,
against the isolated MySQL of that job and a temporary private attachment folder. It registers its own accounts (two
customers and two support agents, the roles set through the operator command), writes real conversations and files,
closes every waiting chat to reach an empty queue, and must never be pointed at the demonstration database.
`--disposable-database` confirms that. It needs the waiting chat of `--seed-demo`, so seed again before a second run.

```sh
python3 scripts/verify_support_browser.py --url http://127.0.0.1:5200 --operator-assembly /path/to/published/OnlineStore.dll --disposable-database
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
| Agent by keyboard | At 1280 and 375 px: Claim, Enter and the Send button, Close conversation, Keep open and Yes, close. After each step the focus is on the expected control, its ring is inside the screen and nothing covers it. The same after a claim that another agent won. |
| Badges and message | The Active and Closed badges and the connection message have at least 4.5:1 contrast in the light and the dark theme. |
| Unread marks | With three active chats, after a reload: a message in a chat that is not open shows the mark. After a lost connection the old mark is still there, a chat that got a message meanwhile is marked too, and every message shows once. No request is answered with 429. |
| Lost connection | At 1280 and 375 px: one message and one Reconnect button, also when the first connection fails. A failed Reconnect keeps the focus; a successful one moves it to the open chat. A drop while the lists load is still retried. |
| Empty queue | Both widths show "No one is waiting." live. |

## Defects found

- SCRUM-241: the customer chat ignores the `Closed` event and only learns that the chat ended after a refused send.
- SCRUM-242: the message field does not get the focus back after a send, so Escape does nothing for a keyboard user.

The script pins both behaviours with a comment; change those lines when the defects are fixed.

## Covered elsewhere

`SupportChatContractTests`, `SupportChatMySqlTests` (a race on the real database), `SupportChatHubMySqlTests` (a real WebSocket),
`SupportChatCloseMySqlTests`, `ChatAttachmentMySqlTests` and `ChatUploadTests` cover the same rules at API level, including
revoked accounts, Range requests and rejected file types.

## Not covered

- Messages that arrived before the agent page was loaded are not marked as unread: the server does not store what an agent has read.
- Mobile checks beyond one 375 px width, and screen reader use.
- Several attachments in one message (the contract allows one file per message).

## Login expiry and revocation (SCRUM-259)

`SupportChatSessionMySqlTests` uses real MySQL, real logins and real sockets. Its test host shortens the cookie lifetime
to a few seconds; the application has no setting or endpoint for that.

| How the login ends | What happens to an open connection |
| --- | --- |
| It expires | The server closes it (`CloseOnAuthenticationExpiration`). A new login reads the history once. |
| Sign-out | The next call is refused and the connection is closed. |
| Deactivation, role or password change | Closed within 5 seconds even if idle, so no later message is pushed to it. |

Before SCRUM-259 an open connection could still send and read after sign-out, and a deactivated agent kept receiving
messages. `SupportSessionFilter` now repeats the HTTP session check on every call of a signed-in connection and every
5 seconds. A message pushed in those 5 seconds can still arrive. Guest connections have no account: a guest's access is
checked per call against the guest cookie, whose 24-hour lifetime is not checked on an open connection.
Attachment downloads are HTTP requests, so the cookie is validated on each one.
