# LendLoop

Borrow what you need. Lend what you don't.

A neighborhood tool-lending board. Neighbors list tools they are willing to lend, request to borrow from each other, and get email notifications and overdue reminders from automated workflows.

Built with Next.js (App Router), Clerk, Convex, n8n and TypeScript. It runs on your own machine with Docker.

![Incoming requests, with each loan's email history](docs/images/incoming.png)

| Public page | Tools |
|---|---|
| ![Public page listing available tools](docs/images/public.png) | ![Signed-in tool list with availability](docs/images/tools.png) |

## What it does

- **Visitors** see the names and categories of available tools.
- **Neighbors** list tools, request them for up to 30 days, approve or decline requests, and mark tools returned.
- **Admins** remove any listing, see all loans, mark Trusted Lenders and resend failed emails.
- **Email** goes out on every change to a request, and daily while a loan is overdue.
- **Late returns** are handled: the next borrower is told the loan is held up, can call it off, and is told when the tool is back.

The full rules are in the [specification](docs/spec.md).

## Prerequisites

- [Node.js](https://nodejs.org) 24 or later
- [Docker](https://docs.docker.com/get-docker/) with Compose
- A free [Clerk](https://clerk.com) account
- A system clock that is synchronized. Clerk rejects sign-ins when it is off by more than a few seconds.
- Free ports: 3000, 3210, 3211, 5678, 6791 and 8025

## Setup

### 1. Get the code

```bash
git clone https://github.com/omernawaz29/lendloop.git
cd lendloop
npm ci
```

### 2. Configure Clerk

In the [Clerk dashboard](https://dashboard.clerk.com):

1. Create an application.
2. Activate the [Convex integration](https://dashboard.clerk.com/apps/setup/convex). It shows the **Frontend API URL**, which you need in step 3.
3. Under **Sessions > Customize session token**, add these claims and keep any already there:

   ```json
   {
     "email": "{{user.primary_email_address}}",
     "name": "{{user.full_name}}"
   }
   ```

4. Require first and last name at sign-up, so that neighbors are shown by name.
5. Optional: keep **Challenge suspicious sign-ups** switched on. It puts a Cloudflare check in front of automated sign-ups.

### 3. Set the environment

Copy `.env.example` to `.env` and fill in the three Clerk values:

| Variable | Where to find it |
|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk dashboard > API keys |
| `CLERK_SECRET_KEY` | Clerk dashboard > API keys |
| `CLERK_JWT_ISSUER_DOMAIN` | The Frontend API URL, such as `https://example-12.clerk.accounts.dev` |

Leave the other values as they are. The defaults work locally, and the next step generates the secrets:

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_CONVEX_URL`, `CONVEX_SELF_HOSTED_URL` | Address of the Convex backend, for the app and the command line |
| `CONVEX_SELF_HOSTED_ADMIN_KEY` | Admin access to Convex. Generated |
| `CONVEX_INSTANCE_SECRET` | Secret of the Convex instance. Generated |
| `N8N_ENCRYPTION_KEY` | Encrypts the credentials stored in n8n. Generated |
| `WEBHOOK_SIGNING_SECRET` | Signs calls from Convex to n8n. Generated |
| `CALLBACK_SIGNING_SECRET` | Signs calls from n8n to Convex. Generated |
| `OPS_EMAIL` | Where automation failures are emailed |

### 4. Start the services

```bash
npm run bootstrap
```

This starts Convex, n8n and a test inbox in Docker, generates the secrets, deploys the backend, and imports and publishes the workflows. The first run downloads and builds images, so it takes a few minutes. It is safe to run again.

### 5. Start the app

Either run it in development mode, in two terminals:

```bash
npm run dev
```

```bash
npx convex dev
```

Or run it in Docker:

```bash
docker compose --profile web up -d --build
```

Then open http://localhost:3000.

### 6. Claim the n8n account

Open http://localhost:5678 and create the owner account. Do this straight away: until you do, anyone who can reach that port can claim it.

## Using it

| Service | Address | Notes |
|---|---|---|
| App | http://localhost:3000 | |
| Test inbox (Mailpit) | http://localhost:8025 | Every email LendLoop sends arrives here. Nothing leaves your machine |
| n8n | http://localhost:5678 | Workflows and their run history |
| Convex dashboard | http://localhost:6791 | Sign in with `CONVEX_SELF_HOSTED_ADMIN_KEY` from `.env` |

To try a whole loan, sign in with two accounts, for example in a normal and a private browser window. List a tool with one, request it with the other, then approve it and mark it returned.

With a Clerk development instance, an address such as `ada+clerk_test@example.com` needs no real mailbox: its verification code is always `424242`.

### Make the first admin

Sign in once, so that your profile exists. Then run:

```bash
npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
```

In Windows PowerShell 5.1, escape the inner quotes:

```powershell
npx convex run users:setRole '{\"email\":\"you@example.com\",\"role\":\"admin\"}'
```

Reload the app to see the **Admin** page.

### See an overdue reminder

Reminders go out daily at 09:00 UTC. To see one without waiting:

1. In the app, request a tool starting today and approve it.
2. Allow the test helpers, and find the request's `_id`:

   ```bash
   npx convex env set ALLOW_DEV_TOOLS true
   npx convex data borrowRequests
   ```

3. Move the loan into the past, using that ID and two past dates:

   ```bash
   npx convex run dev:backdateLoan '{"requestId":"<_id>","startDate":"2026-01-01","endDate":"2026-01-02"}'
   ```

4. In n8n, open **LendLoop: overdue reminders** and press **Execute** at the bottom of the canvas.
5. Read the reminder in the test inbox. Running the workflow again the same day sends nothing more.
6. Switch the helpers off. While they are on, rate limits are off too.

   ```bash
   npx convex env remove ALLOW_DEV_TOOLS
   ```

Held-up loans and unanswered requests are handled by daily jobs shortly after midnight UTC. To run them now: `npx convex run requests:sweepBlocked` and `npx convex run requests:expirePending`.

## Architecture

```
Browser ── Clerk session ──> Next.js ──> Convex (functions, data, HTTP actions)
                                            │  signed webhook        ▲
                                            ▼                        │ signed calls
                                           n8n ──> email ──> Mailpit
```

- A change to a request writes an event in the same transaction. A Convex action posts it to n8n, and retries if that fails.
- n8n sends the email and reports back. Events are claimed before sending, so one change sends one email.
- Once a day, n8n fetches the overdue loans from Convex and reminds each borrower.
- Any failed workflow run emails the operations address (`OPS_EMAIL`) and is listed on the admin page.

| Path | Content |
|---|---|
| `src/` | Next.js pages and components |
| `convex/` | Data model, functions, access rules and tests |
| `n8n/workflows/` | Exported workflows, holding no secrets |
| `scripts/` | Setup scripts and the workflow export check |
| `docs/` | [Specification](docs/spec.md), [implementation plans](docs/plans/README.md) and [changelog](docs/changelog.md) |

## Security

- **Access control is enforced in Convex.** Apart from the public tool list, every function checks who is calling and what they own. Page protection in Next.js is for navigation only. Email addresses are never shown to other users.
- **Calls between Convex and n8n are signed** with HMAC-SHA256, a separate secret for each direction and a five-minute window.
- **Secrets** live in `.env` and in n8n credentials. They are never in code or in exported workflows, and CI checks the exports.
- **Abuse limits:** 10 borrow requests per hour and 20 new listings per day for each account. Names cannot carry links or line breaks into emails.
- **Hardening:** a content security policy and security headers, services bound to `127.0.0.1`, and containers that run as ordinary users.

## Data minimization

- **Stored about a person:** name, email address, sign-in identifier, role and Trusted Lender flag. Passwords and sessions stay with Clerk.
- **Visitors** get tool names and categories only, with no owner details.
- **Other neighbors** see a person's name, never their email address.
- **n8n** receives only what one email needs: the tool name, the dates, the recipient's name and address, and for request notifications the other person's name.
- **Not yet covered:** deleting a Clerk account does not delete the profile in Convex, and n8n keeps names and addresses in its run history until it prunes it.

## Known limits

- It runs locally. There is no live deployment.
- One duplicate email is possible: if n8n stops after sending and before reporting back, the same email is sent again.
- Scheduled jobs run only while the machine and Docker are running. The next run picks up every overdue loan.
- The test inbox has no password and the local services accept any host name, so a malicious website could try to reach them through your browser.
- The setup scripts have been run on Windows. File ownership on Linux and macOS is handled but has not been tried there.

## Running in production

What I would change before real users rely on it, in order.

### 1. Close off access

- A domain, with a reverse proxy providing HTTPS and `Strict-Transport-Security`.
- Only the app, the Convex API and whatever n8n needs to receive calls are reachable. The n8n editor and the Convex dashboard sit behind a VPN or single sign-on.
- HMAC signing stays, with network rules added: n8n and Convex on a private network, or an IP allowlist if the host offers fixed outbound addresses.
- A Clerk production instance, and a real SMTP server with TLS in place of Mailpit (`scripts/n8n-setup.mjs` turns TLS off).
- `ALLOW_DEV_TOOLS` and the helpers it unlocks are removed, so rate limits cannot be switched off.
- Secrets move to a secrets manager and are rotated.

### 2. Personal data

- Deleting a Clerk account removes or anonymizes the Convex profile, through a Clerk webhook.
- n8n stops saving the data of successful runs, and keeps failed runs only as long as they are needed.
- Data processing agreements with every provider that handles personal data. For health data, only providers that will sign a HIPAA business associate agreement.
- Clerk is a reasonable choice for this app. For a more sensitive one I would consider keeping identity in infrastructure I control.

### 3. Operations

- Error tracking, logs and alerts, so that failures do not depend on someone opening the admin page.
- Backups of the Convex and n8n data, with restores tested.
- Deployment added to CI: a staging environment, end-to-end tests, secret and dependency scanning, and a way to roll back.

### 4. Growth

- The overdue, held-up and admin loan queries read every approved loan at once. They need batching before they reach Convex's transaction limits.
- The data is relational. Once filtering or location search needs joins, I would consider moving to PostgreSQL (with PostGIS for location). The cost is a data migration and rebuilding the live updates that Convex provides.

## Development

```bash
npm test                 # unit and component tests
npm run lint
npm run typecheck
npm run check:workflows  # no secrets or pinned data in workflow exports
```

After editing a workflow file, run `npm run n8n:setup`.

## Troubleshooting

| Symptom | What to do |
|---|---|
| Sign-in loops or fails at once | Synchronize the system clock |
| "Your profile could not be saved" | Check the session token claims in step 2 |
| `bootstrap` stops and asks for Clerk values | Fill in `.env`, then run it again |
| A changed `NEXT_PUBLIC_` value has no effect in Docker | Rebuild with `docker compose --profile web up -d --build` |

To stop everything and keep the data: `docker compose --profile web down`. Adding `-v` also deletes all data.
