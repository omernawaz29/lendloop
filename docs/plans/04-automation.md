# Phase 4: Automation

**Goal:** spec section 6: signed, idempotent and visible notifications and reminders.

## Convex

| File | Content |
|---|---|
| `convex/lib/signing.ts` | Sign and verify with Web Crypto, timestamp window |
| `convex/automation.ts` | Create events, claim, record result, record error, overdue list, retry |
| `convex/delivery.ts` | Action that posts the webhook and schedules backoff retries |
| `convex/http.ts` | The four endpoints, each verifying the signature before parsing |
| `convex/dev.ts` | Internal helper to backdate a loan, refused unless the development flag is set |

- The status transition helper from phase 2 inserts the event and schedules delivery in the same transaction.
- A retry first reads the event and stops if it is already sent.
- Phase 2 adds two cases to notify, both to owner and borrower: a loan becoming blocked, found by a daily job, and a loan becoming unfulfilled. The overdue list already excludes blocked loans through `isOverdue`.

## n8n

| File | Content |
|---|---|
| `n8n/workflows/request-notification.json` | Webhook with raw body, verify, claim, email, result, respond |
| `n8n/workflows/overdue-reminders.json` | Schedule, fetch, per-item claim, email, result, fail at end if any failed |
| `n8n/workflows/error-handler.json` | Error trigger, operations email, signed error record |
| `n8n/workflows/signed-call.json` | Sign and send one call to Convex, used by the three above |
| `scripts/n8n-setup.mjs` | Build credentials from `.env`, import, publish, delete the temporary file, restart n8n |
| `scripts/check-workflows.mjs` | Fail on secret-like values or pinned data in exports |

- Secrets are held in Crypto and SMTP credentials; Code nodes never read them, and environment access stays blocked.
- Workflow and credential IDs are fixed, so imports are repeatable.
- The signed request body is sent as the exact string that was signed.

## UI

- Activity line on each loan, for example "Reminder sent 2 days ago"
- Admin list of failed events and workflow errors, with retry

## Tests

- Signatures: valid, tampered body, wrong secret, expired, wrong method or path
- Claim twice, result twice, expired claim, success not overwritten
- Retry exhaustion marks the event failed
- Overdue list excludes returned loans and loans already reminded today

## End-to-end verification

1. Each request change produces the expected email in Mailpit.
2. Backdate a loan, run reminders twice: one email, one event.
3. Send forged requests to the webhook and to an endpoint: both get `401`.
4. Stop n8n and change a request: retries, then failed, then a successful resend.
5. Stop Mailpit: the run fails and the error appears in the app.
6. Stop Convex during a reminder run: the operations email arrives.

The error workflow runs only for scheduled and webhook executions, not manual ones, so steps 5 and 6 must use those triggers.

## Commits

1. Signing helpers
2. Events, endpoints and delivery
3. Workflows, setup script and export check
4. Activity history and admin views

## Done when

Acceptance criteria 2 and 4 to 7 pass.
