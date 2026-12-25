# Support chat backend (SCRUM-91)

The backend uses ASP.NET Core SignalR at `/hubs/support` with the existing
cookie authentication and existing Conversations/ChatMessages schema. No new
migration, separate users table or public staff-role assignment is introduced.
The customer/agent frontend is separate work. Attachment APIs are described below.

## Starting and reconnecting

Get `/api/auth/csrf`, then POST `/api/chat/conversations` with `X-CSRF-TOKEN`.
Customers use their signed-in identity; anonymous callers receive an HttpOnly,
SameSite=Strict `OnlineStore.Chat` cookie (secure over HTTPS). Only its SHA-256
hash is stored in the conversation. Keep that cookie for reconnecting, never
send a guest token in a URL or localStorage. Staff cannot create customer chats.
Start requests are limited to five per minute per source IP.

Connect the SignalR JSON client to `/hubs/support` on the same origin, with
cookies, then invoke:

| Method | Contract |
| --- | --- |
| `Join(id)` | Subscribe to a conversation owned by this customer/guest or assigned to this agent. |
| `WatchQueue()` | SupportAgent only; receive `QueueChanged`, then reload the queue. |
| `Queue(afterId=0)` | SupportAgent only, oldest waiting IDs first, at most 50 rows; use the last ID for subsequent pages. |
| `Claim(id)` | SupportAgent only, atomically claims a waiting conversation, subscribes the agent and returns its status. Exact owner retries succeed; another agent gets 409. |
| `Send(id,body)` | Owner or assigned agent only. Stores trimmed text of 1–2000 characters and returns a server-owned ID/timestamp/sender kind. |
| `History(id,afterId=0)` | Authorized participants only. Returns messages and nextAfterId, 50 per page; reconnect using the last persisted ID. |
| `CustomerContext(id)` | Assigned SupportAgent only: bounded cart items, recent order status/totals and wishlist; guests have no account context. |

Events are `Message(conversationId,message)`, `Claimed(conversation)` and
`QueueChanged()`. Start/claim changes notify watching agents. Clients must render
message text safely. Unrelated customers, guests and agents cannot join/read a
conversation or inspect its customer context. Queue responses exclude messages,
email, addresses, tax IDs and guest credentials. Cross-origin WebSocket attempts
are rejected. Hub errors expose safe status/message text; detailed errors are off.
Authentication expiry closes authenticated connections. Each operation checks the
current database role/active state, rather than trusting a caller-supplied role.

Messages are persistent before broadcast. SignalR transport reconnect does not
guarantee delivery: reload History after reconnect to recover missed events.
A manually retried Send creates another message; the API does not claim
exactly-once message delivery. History remains readable for closed conversations,
but sending or claiming a closed conversation is rejected.

## Verification

`SupportChatTests` covers guest isolation, queue ordering, claiming/retries,
invalid/oversized messages, closed chats and assigned-agent-only context.
`SupportChatMySqlTests` races two claims on the real database, verifies one
winner, and checks persisted guest/agent sender identities and history cursors.
`SupportChatHubMySqlTests` exercises actual SignalR WebSocket handshake, room
subscription, live broadcast, persistent messages, denied room access and CSRF
on conversation creation. Run with ONLINESTORE_TEST_MYSQL pointing to a guarded
local database ending in `_tests`; never use the demo database for tests.

## Attachment upload (SCRUM-230)

`POST /api/chat/conversations/{id}/attachments` uses the existing account or
HttpOnly guest cookie and requires a fresh `X-CSRF-TOKEN`. Send multipart/form-data
with exactly one part named `file` and an optional text part named `body` (at most
2000 trimmed characters). No client-supplied sender, message ID, path or MIME
metadata is trusted. Attachment-only messages are supported; ordinary text-only
messages continue through SignalR `Send`.

Supported pairs: PDF (`application/pdf`, .pdf), PNG (.png), JPEG (.jpg/.jpeg), GIF
(.gif), WebP (.webp), MP4 (.mp4, recognized ftyp brands) and WebM (.webm). MIME,
extension and binary signature must agree. SVG/HTML and other types are rejected.
Signature checks do not constitute a malware scan. The limit is **10 MiB per file**,
one file per request/message; the request envelope has 64 KiB of overhead. Each
source IP is limited to 10 upload requests/minute; 429 includes Retry-After.

201 returns the persisted message, including an attachment metadata array:

```json
{"id":123,"sender":"Guest","body":"","sentAt":"2026-12-16T12:00:00Z","attachments":[{"id":45,"fileName":"report.pdf","contentType":"application/pdf","size":1024}]}
```

The same object is broadcast as `Message(conversationId, message)` only after the
database commit. A broadcast failure does not roll back the purchase-independent
chat message; reconnect clients reload history. Upload does not guarantee
exactly-once sending: a manual retry after a lost successful response may create
another message. File download and attachment-rich history are specified below (SCRUM-238).

`ChatAttachments:StoragePath` (or `ChatAttachments__StoragePath`) defaults to
`App_Data/chat-attachments` under the backend content root. Configure a persistent
private directory outside wwwroot and back it up together with the database.
Storage keys are generated random filenames, never returned to clients. Bytes are
streamed to staging files with a hard size limit, signature-checked, hashed with
SHA-256 and renamed atomically. Invalid/interrupted staging files and known
pre-commit failures are cleaned. The service locks the conversation and rechecks
role/ownership/closed status before saving the message and its attachment in one
transaction. If commit acknowledgement is lost, the file is retained rather than
risk deleting a committed message's data. A process crash may likewise leave an
unreferenced private file; operational cleanup must reconcile against database
keys and must never delete referenced files.

Errors: 400 invalid form/empty file/body, 404 unknown or inaccessible conversation,
409 closed conversation, 413 file/request too large, 415 unsupported or mismatched
content, 429 upload limit. Private responses carry `Cache-Control: no-store`.
Tests use temporary private storage and the guarded local `_tests` database;
never point verification at the demonstration database.

## Attachment downloads and history (SCRUM-238)

Every message (SignalR Send, upload response, live Message event, History page)
now has an `attachments` array. Plain text messages return `[]`; attachment-only
messages have an empty body. Each entry contains only `id`, `fileName`,
`contentType` and `size`. History is still ordered/cursor-paginated by persistent
message ID, with attachments ordered by attachment ID. Do not persist a guest
credential in the browser; normal same-origin cookies authorize downloads too.

`GET /api/chat/conversations/{conversationId}/attachments/{attachmentId}` downloads
the attachment. Use `?inline=true` for a browser preview. The UI constructs this
URL from the current conversation and returned attachment ID; storage keys,
filesystem paths, hashes and internal relationship entities are never serialized.
Fetch authorization is checked on **every** request against database-backed
current account activity/role and conversation ownership/assignment. Knowing an
attachment ID, being another agent, or being a SalesManager/ProductManager grants
no access. Files remain readable by the authorized participants after closing a
conversation. Guests without the matching HttpOnly cookie are denied.

Successful responses carry the validated content type, sanitized Content-Disposition
filename, Cache-Control: no-store, X-Content-Type-Options: nosniff and a sandboxed
CSP. Default disposition is attachment; preview is explicitly inline. The shared
security middleware preserves this stricter response CSP. Range requests support
video playback while retaining authorization. A missing attachment/conversation,
wrong participant, stale/revoked account, invalid stored filename/key, missing file,
size mismatch or SHA-256 integrity mismatch returns a safe 404. Storage streams
are disposed on failure and by the HTTP result after streaming.

Verification: ChatAttachmentMySqlTests covers guest/customer/assigned agent HTTP
uploads/downloads, CSRF and role isolation, closed chats, revoked accounts,
Range/inline/privacy headers, missing/corrupt files, persisted history and an
actual SignalR WebSocket receiving uploaded metadata. ChatUploadTests exercises
signature allowlists, forged/oversized/empty/cancelled streams, filename safety,
private storage and cleanup when a conversation closes during upload.

## Customer chat screen (SCRUM-228)

`ChatLauncher` (frontend `components/ChatLauncher.jsx`) is rendered by the shared `Layout`, so guests and customers see it on
every route; staff accounts do not. Opening the panel gets a fresh CSRF token, POSTs `/api/chat/conversations`, connects to
`/hubs/support`, calls `Join` and loads `History`. The Vite dev server forwards `/hubs` with WebSocket support.

- `lib/chat-api.js` talks to the backend (start, `Join`, `Send`, `History` with its cursor); `lib/chat-state.js` holds the pure
  rules (message merge by server ID, send limits, status text, error messages); `hooks/useSupportChat.js` keeps the state in
  the Layout, so the conversation survives navigation between pages.
- The client sends only the message text. Sender kind, IDs and timestamps come from the server; no role or guest credential is
  read, stored or sent. After a transport reconnect the hook calls `Join` again and reads `History` after the last message
  it has, as this document requires. A change of account clears the chat.
- Errors are shown with frontend-owned sentences; the server's text is never displayed. A `409` on `Send` marks the chat closed.
- A `Closed` event for the open conversation switches the panel to the closed state at once ("This conversation is closed." and
  "Start a new conversation") and forgets the stored conversation number (SCRUM-241). After a reload the status is unknown, so
  a closed chat is still discovered from the 409 on `Send`.
- After a send the message field gets the keyboard focus back once the send has ended (it is disabled while sending), so Escape
  closes the panel and returns the focus to the launcher without a click (SCRUM-242).
- The agent side is SCRUM-229. A conversation can only be closed once the backend has a close operation (SCRUM-231); the
  screen already handles the closed state.

## Customer chat: attachments, reload and session safety (SCRUM-236)

- **Attachments.** The message form has "Attach a file" (PDF, PNG, JPEG, GIF, WebP, MP4, WebM). `lib/chat-attachments.js`
  refuses an unsupported type, a name/MIME mismatch, an empty file and one over 10 MB before uploading; the server still
  decides. The upload is `POST /api/chat/conversations/{id}/attachments` (multipart `file` and optional `body`, fresh CSRF
  token) with an `XMLHttpRequest`, so the panel can show progress and a Cancel button. A file can be sent without text. While
  an upload runs the form is locked, so nothing is sent twice. Failures are shown with frontend-owned sentences for 400, 404,
  409, 413, 415 and 429. The saved message is merged by its server ID, so the live `Message` event does not add it twice.
- **Showing and opening.** Every address is built from the two numbers (`/api/chat/conversations/{id}/attachments/{attachmentId}`,
  `?inline=true` to preview). Images show a preview, videos play inline, every file has Download and (except videos) Open in a
  new tab. File names are text. The browser's cookie authorizes each request; there are no public file URLs.
- **Reload.** The server has no "my open conversation" call, so the tab remembers only the conversation number and the
  identity it belongs to (`siesta.support-chat` in sessionStorage: this tab only, gone when it closes). Opening the chat after
  a reload `Join`s that conversation and reads its `History`. If the server answers 404 (another owner, an expired guest
  cookie, a removed conversation) the number is dropped and a new conversation starts. Messages and guest credentials are
  never stored.
- **Account changes.** A stored number is used only for the same identity (`account:<id>` or `guest`); after a login, a logout
  or another account it is ignored and removed, and the open chat is cleared. A 404 or 409 from Send or an upload marks the
  conversation ended and removes the number.
- **Status after a reload.** `Join` and `History` do not return the conversation's status. The screen says "Conversation
  restored." until a `Claimed` event arrives, and a 409 on send turns it into the closed state. If `Join` ever returns a
  `ChatView`, the client uses its status without any change.

## Agent workspace contract: assigned chats, closing, customer context (SCRUM-231)

Consumers: the agent workspace (SCRUM-229) and the customer chat (SCRUM-228). No new table or migration:
`Conversations.ClosedAt` and the claim columns already exist. JSON names below are what the SignalR client receives (camelCase).

| Hub method | Who | Contract |
| --- | --- | --- |
| `Assigned(state="all", afterId=0)` | SupportAgent only | The agent's own conversations, oldest ID first, 50 per page. `state` is `all`, `active` or `closed` (anything else: 400). Returns `{ chats, nextAfterId }`; pass `nextAfterId` as `afterId` for the next page (null = last page). Other agents' and waiting chats never appear. |
| `Close(id)` | Assigned SupportAgent only | Closes the chat and returns the `ChatView`. Closing an already closed chat returns the same view and the first `closedAt` (idempotent). Unknown, waiting and other agents' chats answer 404; customers, guests and other roles 403. |
| `CustomerContext(id)` | Assigned SupportAgent only | Typed, bounded snapshot (below). Still readable after the chat is closed. |

`chats[]` items: `id`, `status` (`Active` or `Closed`), `createdAt`, `claimedAt`, `closedAt`, `isGuest`, `customerName` (null for
guests), `lastMessageAt` (null while there are no messages). The list has no email, address, tax ID or message text.

`ChatView` (returned by `Claim`, `Close`, the queue and the events) now also has `closedAt` (null until closed).

`CustomerContext` result: `customerId`, `name`, `email`, `cart[]` (`productId`, `name`, `quantity`; at most 100),
`orders[]` (`id`, `status`, `grandTotal`, `deliveryStatus`; newest 20; `deliveryStatus` is the status of the order's latest
delivery or null) and `wishlist[]` (`productId`, `name`; at most 100). For a guest `customerId`, `name` and `email` are null and
the lists are empty. Only name and email are exposed from the profile; password hash, tax ID, home address, payment data and
tokens are never part of it.

Events: `Closed(chatView)` is sent to everyone who joined the conversation's room (the customer sees it live; after a reload
they learn it from the 409 on `Send` as before). `Message`, `Claimed` and `QueueChanged` are unchanged.

Rules that did not change or are now enforced under a row lock:
- A closed conversation stays readable (`History`, attachments, `CustomerContext` for its agent) but rejects `Send`, uploads
  and `Claim` with 409. `Send` and `Close` take the same conversation row lock, so no message is stored after the close.
- Competing `Claim`s still have one winner (the other gets 409); only the winner sees the chat in `Assigned`.
- Every call re-checks the current database role and active flag, so a deactivated agent is refused at once (403, or 404 for
  conversation reads); an expired login also closes the socket (`CloseOnAuthenticationExpiration`).
- After a reconnect: call `Join(id)` again, `History(id, lastMessageId)` for missed messages and `Assigned(state, lastChatId)`
  or `Queue(lastId)` for lists. The server does not replay events.
- Not part of this task: a customer-side close, reopening a closed chat and unread counters.

Tests: `SupportChatContractTests` (assigned list/paging/filters, close rules, closed-chat behaviour, typed context, deactivated
agent, resume), `SupportChatCloseMySqlTests` (parallel closes; no message after the close; needs `ONLINESTORE_TEST_MYSQL`).

## Agent workspace screen (SCRUM-229, SCRUM-237)

`/support` (`pages/SupportPage.jsx`, state in `hooks/useSupportWorkspace.js`, pure rules in `lib/support-chat.js`, upload in
`lib/support-upload.js`, parts in `components/support/`) uses the contract above: `WatchQueue`, `Queue`, `Claim`, `Join`,
`History`, `Send`, `Assigned("all", afterId)` (paged until `nextAfterId` is null), `Close`, `CustomerContext`, and the
`Message`, `Claimed`, `Closed` and `QueueChanged` events.

- **Queue and claim.** The queue reloads on `QueueChanged`. A losing `Claim` (409) shows "Another agent already claimed this
  conversation." and reloads the queue; nothing is opened.
- **My chats.** Loaded from `Assigned` on connect and after every reconnect, so a page reload keeps them. Rows show the customer's
  name ("Guest" for guests), the conversation number and Active or Closed; a dot marks new customer messages in a chat that is not open.
- **Messages.** Opening a chat calls `Join`, then reads `History` page by page. After a reconnect the page calls `WatchQueue`,
  `Assigned`, `Join` and `History` again; messages are merged by server ID, so a live event and a history page never show one
  message twice. Text goes through `Send`; a file through the upload endpoint with progress. Text is rendered as text only.
- **Closing.** "Close conversation" asks once, then calls `Close`. A closed chat stays readable (messages, files, customer
  context) and its composer is replaced by a note; a `Closed` event or a 409 shows the same state.
- **Customer panel (SCRUM-237).** Name, email, cart, recent orders with delivery status and wishlist from `CustomerContext`; a
  guest shows "Guest: no account, cart or order history." The panel is emptied before another conversation opens, so one
  customer's data is never shown for another, and an error or lost session shows no data.
- **Files.** PDF, PNG, JPEG, GIF, WebP, MP4 and WebM up to 10 MiB are checked in the browser first (the server decides), uploaded with
  a progress bar and CSRF token, and shown with an inline preview (images, videos), Open and Download built from the two ids only.
- **Errors.** Frontend-owned sentences by status; the server's text is never displayed. A 401 or 403 ends the session view.
