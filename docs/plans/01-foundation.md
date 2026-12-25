# Phase 1: Foundation

**Goal:** a signed-in user reaches a working Next.js app backed by a self-hosted Convex, with the integration risks proven and CI running.

## 1. Integration spike

Done first, with throwaway code that is not committed. Confirm that:

1. The Convex container accepts a Clerk token (spec section 2).
2. The token carries `name` and `email`. If not, add the claims to the Clerk session token.
3. A Convex action reaches `http://n8n:5678`.
4. An n8n HTTP Request node reaches `http://backend:3211`.
5. n8n workflows can be imported and published from its command line on a fresh instance.

Stop and reassess if any check fails.

## 2. Scaffold

- `create-next-app` 16: TypeScript, App Router, `src/`, Tailwind, ESLint, npm
- Node version in `.nvmrc` and `package.json` `engines`
- `.gitattributes` with LF line endings, so scripts and config work inside containers
- Scripts: `lint`, `typecheck`, `test`, `build`
- Vitest with `convex-test` and the edge runtime environment

## 3. Compose environment

- `docker-compose.yml`: `backend`, `dashboard`, `web`, `n8n`, `mailpit`
- Pinned image tags or digests, health checks, named volumes, ports on `127.0.0.1`
- `web`: multi-stage `Dockerfile` with Next.js standalone output, non-root user, public values as build arguments
- `.env.example` listing every variable with a comment and no values
- `scripts/bootstrap.mjs`: generates the random secrets into `.env`, obtains the Convex admin key, and sets the Convex environment variables. Safe to run again.

## 4. Authentication

- `convex/auth.config.ts` using `CLERK_JWT_ISSUER_DOMAIN`
- Providers: `ClerkProvider` and `ConvexProviderWithClerk`
- `src/proxy.ts` with `clerkMiddleware`. It does not protect routes by path, which Clerk has deprecated; signed-in pages check the session themselves (phase 3).
- Header with sign-in and user button
- `users.store` run on sign-in

## 5. Schema and access control

- `convex/schema.ts`: tables and indexes for spec section 5
- `convex/lib/functions.ts`: `authedQuery`, `authedMutation`, `adminQuery`, `adminMutation` using `convex-helpers`
- `users.setRole` (internal) and `users.me`

Tests: anonymous callers rejected, non-admins rejected from admin wrappers, `users.store` idempotent and never changing the role.

## 6. CI

GitHub Actions on pull requests and `main`: install, lint, type check, test, build. The build uses placeholder public values and no secrets.

## Commits

1. Scaffold and tooling
2. Compose environment and bootstrap script
3. Schema and access-control wrappers with tests
4. Clerk and Convex authentication
5. CI workflow

## Done when

A new user signs in at `localhost:3000`, appears in the `users` table with name and email, and CI passes.
