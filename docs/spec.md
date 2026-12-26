# LendLoop specification

LendLoop is a neighborhood tool-lending board. Neighbors list tools they are willing to lend, request to borrow from each other, and get email notifications and overdue reminders from automated workflows.

Tagline: **Borrow what you need. Lend what you don't.**

## 1. Scope

In scope:

- A public page listing available tools
- Signed-in lending: listings, borrow requests, approvals, returns
- Two roles, `user` and `admin`, enforced in the backend
- Request notifications and daily overdue reminders through n8n
- Automation history on each loan
- A local Docker Compose environment

Out of scope: live deployment, payments, messaging between users, ratings, photo uploads and time-of-day booking.

## 2. Architecture

| Component | Role |
|---|---|
| Next.js (App Router, TypeScript) | Web application |
| Clerk (hosted, development instance) | Authentication |
| Convex (self-hosted backend) | Data, business rules, access control, HTTP endpoints for n8n |
| n8n | Notification, reminder and error workflows |
| Mailpit | Local SMTP server and inbox |

```
Browser ── session ──> Clerk
Browser ── page ─────> Next.js (:3000)
Browser ── data ─────> Convex (:3210)
Convex  ── signed webhook ──> n8n (:5678) ── SMTP ──> Mailpit (:8025 inbox)
n8n     ── signed request ──> Convex HTTP actions (:3211)
```

All services except Clerk run in Docker Compose, with ports bound to `127.0.0.1`. Containers reach each other by service name. The Convex dashboard runs on `:6791`.

## 3. Roles and permissions

| Action | Anonymous | User | Admin |
|---|---|---|---|
| See available tools (name and category only) | Yes | Yes | Yes |
| See all tools with status and owner name | No | Yes | Yes |
| Create a listing | No | Yes | Yes |
| Edit a listing | No | Own | Own |
| Remove a listing | No | Own | Any |
| Request to borrow | No | Others' tools | Others' tools |
| Cancel a pending request | No | Own requests | Own requests |
| Cancel an approved loan before it starts | No | Own requests or tools | Own requests or tools |
| Approve or decline | No | Own tools | Own tools |
| Mark returned | No | Own tools | Own tools |
| See all loans | No | No | Yes |
| Set "Trusted Lender" | No | No | Yes |
| See failed automation and retry it | No | No | Yes |

Rules:

- Permissions are checked inside Convex functions. UI checks only hide controls.
- The caller's identity comes from the verified Clerk token, and the role from the database. Neither is accepted as a function argument.
- A role is changed only by an internal function run from the command line. No client can call it.

## 4. Domain rules

### Tools

| Field | Rule |
|---|---|
| Name | Required, 1 to 80 characters |
| Category | Power tools, garden, kitchen, camping, cleaning, other |
| Condition | New, good, fair, worn |
| Description | Required, up to 500 characters |

Availability is derived from loans, never stored:

- **On loan:** an approved, unreturned loan has started
- **Reserved:** an approved loan starts in the future
- **Available:** neither

The public page lists tools that are not removed and not on loan.

### Requests

```
pending ──approve──> approved ──mark returned──> returned
   ├──decline──> declined   └──cancel (before start)──> cancelled
   └──cancel───> cancelled
approved ──never handed over──> unfulfilled
pending ──dates pass──> expired
```

- Dates are whole days in UTC, written `YYYY-MM-DD`, with both ends included.
- A loan starts at most 90 days ahead, and a user can have at most three pending requests for one tool.
- The start date is today or later, the end date is not before the start date, and a loan lasts at most 30 days.
- A user cannot request their own tool, or hold two pending requests for overlapping dates on one tool.
- A request cannot overlap an approved, unreturned loan. An overdue loan counts as occupying the tool until it is returned.
- Approving a request declines every other pending request that overlaps it, in the same transaction.
- Either side can cancel an approved loan before its start date. From the start date on, it ends only when the owner marks it returned.
- A pending request whose end date has passed cannot be approved. A daily job marks it `expired` and emails the borrower, working in batches.
- **Blocked:** an approved loan whose start date has arrived while an earlier loan of the same tool is still out. It is not overdue, cannot be marked returned, and either side can cancel it. Both are emailed once.
- **Unfulfilled:** a blocked loan whose whole period passes without being cancelled. A daily job closes it, as does a late return of the earlier loan.
- If the earlier loan is returned within the blocked loan's period, that loan goes ahead for the remaining days. It can still be cancelled by either side, and after its end date by the owner only, because the borrower may have the tool. The borrower is emailed that the tool is back, unless the loan period ends before the email can be sent.
- Queries take the current UTC date as an argument, so results are not cached past midnight. Changes to data use the server clock.
- A loan is **overdue** when it is approved, unreturned and its end date is before today.

### Removing a listing

Removal archives the tool, so loan history is kept. Pending requests for it are declined. An owner cannot remove a tool with an approved, unreturned loan. An admin can. Loans not yet handed over (upcoming or blocked) are then cancelled and both sides emailed; a loan under way stays visible and returnable.

## 5. Data model

| Table | Fields |
|---|---|
| `users` | `tokenIdentifier`, `name`, `email`, `role`, `trustedLender` |
| `tools` | `ownerId`, `name`, `category`, `condition`, `description`, `archivedAt?` |
| `borrowRequests` | `toolId`, `ownerId`, `borrowerId`, `startDate`, `endDate`, `status`, `decidedAt?`, `returnedAt?`, `heldUpAt?` |
| `automationEvents` | `key`, `kind`, `requestId`, `recipientId`, `notice?`, `reminderDate?`, `delivery`, `attempts`, `claimedAt?`, `claimedBy?`, `sentAt?`, `lastError?` |
| `automationErrors` | `executionId`, `workflow`, `node`, `message` |

A user profile is created or updated from the Clerk token at sign-in. The token must carry the user's name and email, which are added as custom claims on the Clerk session token.

`automationEvents` is both the delivery queue and the activity history. `delivery` is `queued`, `claimed`, `sent`, `failed` or `skipped`. A notification that no longer matches its request is `skipped` instead of sent. So is a failed reminder once a later one replaces it or the loan closes.

## 6. Automation

### 6.1 Events and recipients

| Request change | Recipient | Event key |
|---|---|---|
| Created | Owner | `request:<requestId>:pending` |
| Approved | Borrower | `request:<requestId>:approved` |
| Declined, including automatically | Borrower | `request:<requestId>:declined` |
| Cancelled | The other party | `request:<requestId>:cancelled` |
| Returned | Borrower | `request:<requestId>:returned` |
| Blocked by an earlier loan | Owner and borrower | `blocked:<requestId>:owner`, `blocked:<requestId>:borrower` |
| Unfulfilled | Owner and borrower | `request:<requestId>:unfulfilled:owner`, `request:<requestId>:unfulfilled:borrower` |
| Held-up tool returned | Borrower | `ready:<requestId>` |
| Pending request expired | Borrower | `request:<requestId>:expired` |
| Cancelled by an admin removing the listing | Owner and borrower | `request:<requestId>:removed:owner`, `request:<requestId>:removed:borrower` |
| Overdue, once per day | Borrower | `reminder:<requestId>:<YYYY-MM-DD>` |

### 6.2 Signing

Both directions use HMAC-SHA256, each with its own secret.

| Header | Value |
|---|---|
| `X-LendLoop-Timestamp` | Unix time in seconds |
| `X-LendLoop-Signature` | `sha256=<hex digest>` |

| Direction | Signed string |
|---|---|
| Convex to n8n | `<timestamp>.<raw body>` |
| n8n to Convex | `<timestamp>.<METHOD>.<path>.<raw body>` |

The receiver recomputes the signature over the raw body, compares in constant time, and rejects timestamps more than 300 seconds from its own clock. Failures get `401` and change nothing.

### 6.3 HTTP endpoints (Convex)

| Endpoint | Purpose | Response |
|---|---|---|
| `GET /automation/overdue` | Overdue loans with no reminder sent today | `{ items: [{ key, toolName, endDate, daysOverdue, recipientName, recipientEmail }] }` |
| `POST /automation/events/claim` | `{ key, runId? }`: reserve an event before sending. The same run may claim again if it lost the reply | `{ claimed: true }`, or `{ claimed: false, reason }` |
| `POST /automation/events/result` | `{ key, ok, error? }`: record the outcome | `{ delivery }` |
| `POST /automation/errors` | `{ executionId, workflow, node, message }` | `{ recorded }` |

The notification webhook body carries `key`, `status`, `toolName`, `startDate`, `endDate`, `recipientName`, `recipientEmail`, `recipientRole` (`owner` or `borrower`) and `otherPartyName`. Payloads contain no user IDs and no other personal data.

### 6.4 Idempotency

- Every send follows claim, send, report result.
- A claim on a sent event returns `claimed: false` with reason `sent`. A claim held by another run returns `in_progress`.
- A claim expires after 10 minutes, so a crashed run can be retried.
- Repeating a result changes nothing. A success is never overwritten by a failure.
- Errors are recorded once per execution ID.

SMTP offers no exactly-once delivery: if n8n stops after sending and before reporting, the same email can be sent once more.

### 6.5 Workflows

| Workflow | Trigger | Behavior |
|---|---|---|
| Request notification | Webhook | Verify signature, claim, send email, report result. Respond `200` when sent or already sent, otherwise a non-2xx status |
| Overdue reminders | Daily schedule | Fetch overdue loans; claim, send and report each one. One failure does not stop the others, but the run ends as failed |
| Error handler | Any failed workflow | Email the operations address, then record the error in Convex. The email does not depend on Convex |
| Signed call to Convex | Called by the others | Sign a request and send it, retrying on failure |

The reminder schedule runs at 09:00 UTC. Held-up and lapsed loans are found by a daily Convex job at 00:05 UTC, and unanswered requests are expired at 00:10 UTC.

### 6.6 Failure handling

- n8n HTTP and email steps retry on failure.
- Convex retries a failed webhook after 1, 5, 15 and 60 minutes. After the fifth attempt the event is `failed`.
- Admins see failed events and workflow errors in the app and can queue a failed notification again. A failed reminder is picked up by the next daily run.
- Each failed attempt is a failed workflow run, so a long outage produces one operations email per attempt.

## 7. User interface

| Route | Access | Content |
|---|---|---|
| `/` | Public | Name, tagline, available tools, "Sign in to lend or borrow" |
| `/tools` | Signed in | All tools with status, category filter, request form, Trusted Lender badge |
| `/listings` | Signed in | The user's tools: add, edit, remove |
| `/requests` | Signed in | Requests the user made, with cancel and activity |
| `/incoming` | Signed in | Requests for the user's tools: approve, decline, cancel an upcoming loan, mark returned, activity |
| `/admin` | Admin | All loans, all listings, users, failed automation |

The tool lists and the admin user list are paginated, at most 50 items a page, with a "Load more" button. Request lists include every pending and approved request, plus the 200 most recent of any status. The admin loan list includes every approved loan, plus up to 200 returned and 200 unfulfilled ones, latest end date first.

Screens take today's date from the server's clock, not the device's.

Each signed-in page checks the session on the server and redirects signed-out visitors. This is for navigation; Convex enforces access to data.

The design is deliberately plain and consistent:

- Responsive from 360 px wide
- Keyboard accessible, with labeled fields, visible focus and WCAG AA contrast
- Loading, empty and error states on every list and form
- Confirmation before destructive actions

## 8. Security

- Secrets live in environment variables and n8n credentials, never in code or exported workflows. CI checks exported workflows.
- Function arguments are validated by Convex validators, and lengths and dates by the functions.
- Public and user-facing queries return explicit field lists. Email addresses are never sent to other users.
- Development-only helpers refuse to run unless an explicit environment flag is set.

### Limits and input

- One account can send 10 borrow requests per hour and create 20 listings per day. Cancelling or removing does not reset the count. The local test switch `ALLOW_DEV_TOOLS` turns the limits off; it is unset by default.
- Tool and user names are cleaned when saved and again when put into an email. Words that are plainly links or email addresses are removed, as are line breaks, angle brackets and invisible characters that reorder or split text. A bare `word.word` is kept with a space after the dot, so it cannot be linked. Other text is left as typed, and input over 320 characters is refused.
- Sign-up is protected by Clerk's challenge for suspicious sign-ups (Cloudflare Turnstile), which is set in the Clerk dashboard.

### Hardening

- Pages are served with a content security policy that allows scripts by per-request nonce, plus framing, content type, referrer and permissions headers. The server does not name its framework.
- Services listen on `127.0.0.1` only and run as ordinary users.

### Known limits

This project runs locally and is not set up for production. Before any deployment:

- Claim the n8n owner account. Until someone does, anyone who can reach port 5678 can.
- The local services accept any host name and Mailpit has no login, so a malicious website could try to reach them through the browser (DNS rebinding).
- Add HTTPS, `Strict-Transport-Security`, a real mail server and backups.

## 9. Acceptance criteria

1. A signed-out visitor sees only tool names and categories.
2. A user can list, request, approve and return a tool, and each change emails the right person.
3. Every forbidden call in the permission table is rejected by Convex.
4. Forged, tampered and expired signatures are rejected in both directions.
5. Running the reminder workflow twice on one day sends one email per overdue loan.
6. With n8n stopped, a request change is retried, then shown as failed, and can be resent.
7. A failed workflow run produces an operations email and a record in the app.
8. A fresh clone runs by following the README.
