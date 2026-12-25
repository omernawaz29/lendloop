# LendLoop

Borrow what you need. Lend what you don't.

A neighborhood tool-lending board built with Next.js, Clerk, Convex and n8n. Work in progress. See the [specification](docs/spec.md) and [implementation plans](docs/plans/README.md).

## Development

Requires Node 24 or later, Docker, and a Clerk application with the Convex integration activated.

1. `npm ci`
2. Copy `.env.example` to `.env` and fill in the three Clerk values.
3. `npm run bootstrap` starts the services and deploys the backend.
4. Run `npm run dev` and `npx convex dev` in two terminals, then open http://localhost:3000.

To run the web app in Docker instead of step 4: `docker compose --profile web up -d --build`.
