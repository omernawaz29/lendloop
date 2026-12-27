# Changelog

Changes, fixes and decisions made while building, in order. The [specification](spec.md) always describes current behavior; this file records how it got there.

## Phase 5: Documentation

- The README covers every environment variable, data minimization and the changes needed for production.
- Setup, usage, architecture, security and known limits in the README, with screenshots.
- Verified by following the README in a fresh clone with empty volumes.

## Security fixes

From an audit of the running stack.

- Borrow requests and new listings are rate limited per account.
- Names can no longer carry links or line breaks into emails.
- Unreadable calls to the n8n webhook are refused without raising an alert.
- Security headers and a content security policy were added.
- The Convex backend and Mailpit no longer run as root. A one-time step changes the owner of an existing data volume.
- `main` is protected on GitHub.
- Fixed in review: long names are refused before they are processed, hidden characters no longer get links through, ordinary names are no longer cut or altered, long names with emoji no longer block sign-in, and profile picture previews are allowed by the content security policy.

## Lending gaps

Found by edge-case testing after phase 4.

- A borrower kept waiting by a late return is emailed when the tool is back.
- Requests nobody answered become `expired` once their dates pass, and the borrower is told.
- When an admin removes a listing, loans not yet handed over are cancelled and both sides told.
- Fixed in review: the removal confirmation warns admins everywhere that loans are cancelled, the "tool is back" email is dropped once the loan period ends, and requests expire in batches.

## Phase 4: Automation

Added

- Email notifications for each request change and for held-up and missed loans, daily overdue reminders and an error workflow.
- Signed calls in both directions, claim-before-send idempotency and retries after 1, 5, 15 and 60 minutes.
- Activity history on each loan, and an admin view of failed emails and workflow runs with resend.
- A check in CI that exported workflows hold no secrets or pinned data.

Fixed in review

- Retries and resends no longer send a notification that has become untrue.
- Failed reminders leave the admin list once replaced or the loan closes.
- A lost claim reply no longer skips that day's reminder, and admins see the mail server's error rather than the webhook status.
- Activity times stay correct in tabs left open.
- `npm run n8n:setup` updates the signing secrets on both sides, removes its temporary secrets even after a failure, and sets file ownership for Linux and macOS hosts.
- Setup now waits until n8n has registered the notification webhook before reporting success.

Changed from the plan

- A fourth workflow signs and sends every call to Convex, so the signing logic exists once.
- The bootstrap script now also imports and publishes the n8n workflows (`npm run n8n:setup` repeats that step alone).
- The webhook payload includes `recipientRole`, so emails can be worded for the owner or the borrower.

## Phase 3: Application UI

Added

- Public page, tool browsing with a category filter, listings, requests, incoming requests and admin pages.
- Pagination for the public tool list, the signed-in tool list, the user's listings and the admin user list, with at most 50 items a page. Before this, those lists stopped at 200 entries.
- Component tests for form validation, error messages and list states.

Fixed after code review

- Paginated lists could skip or repeat items when a loaded page was split, because the end cursor was dropped.
- A device with the wrong date crashed the public page. Screens now use the server's date, and every page has an error screen.
- A category such as `toString` in the URL broke the tools page.
- Declining a request now asks for confirmation.
- A new account whose profile failed to save showed a spinner indefinitely.
- A confirmation dialog reopened with the previous error.

Fixed after browser testing

- A long word in a tool name or description stretched the page far past the screen width.
- Navigation links wrap on narrow screens instead of being cut off.

Changed

- A page of the public list can hold fewer items than requested, because tools on loan are removed after the page is read.
- Tool lists show newest listings first, within each category where the list is ordered by category.

## Phase 2: Lending core

Added

- Tool, borrow request and admin functions with the rules in the specification.
- Either side can cancel an approved loan before it starts. The specification had no way to call one off.
- Loan states for an earlier loan that is returned late: a waiting loan is **blocked**, becomes **unfulfilled** if its period passes, or goes ahead and stays cancellable.

Fixed after code review

- A borrower could be left with a loan for a tool they never received, later shown as overdue.
- One account could flood a tool with requests. Loans now start at most 90 days ahead, with at most three pending requests per user and tool.
- A signed-out visitor could probe when tools were booked by sending other dates to the public list, which now accepts only today, give or take a day.
- Long histories could push open loans off the request lists.
- Owners were offered approval for requests that clashed with a loan.

Changed

- Queries take the current date as an argument, following Convex guidance on caching.
- The Convex command line no longer writes AI assistant instruction files.

## Phase 1: Foundation

Added

- Next.js app, Docker Compose services, bootstrap script, database schema, Clerk sign-in, role-checked function wrappers and CI.

Changed from the plan

- Settings live in `.env`, so that Docker, Next.js and Convex read one file.
- Signed-in pages check the session themselves, because Clerk has deprecated protecting routes by path.
- Convex images are pulled from `ghcr.io/convex`, where they are now published.
- Clerk session tokens need custom `email` and `name` claims.

Fixed after code review

- The bootstrap script failed when the project path contained spaces, and passed quotes from `.env` on to Convex.
- A profile error stayed on screen after sign-out.
- A blank name was stored as blank instead of using the default.
- Node 24 is now required, and the unusable `npm start` script was removed.
