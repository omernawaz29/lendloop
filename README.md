# LendLoop

Borrow what you need. Lend what you don't.

A neighborhood tool-lending board built with Next.js, Clerk, Convex and n8n. Work in progress. See the [specification](docs/spec.md) and [implementation plans](docs/plans/README.md).

## Development

Requires Node 24 or later, Docker, and a Clerk application with the Convex integration activated. Keep the system clock synchronized: Clerk rejects sign-ins when it is off by more than a few seconds.

1. `npm ci`
2. In the Clerk dashboard:
   - Under **Sessions > Customize session token**, add these claims and keep any already there:

     ```json
     {
       "email": "{{user.primary_email_address}}",
       "name": "{{user.full_name}}"
     }
     ```

   - Require first and last name at sign-up, so neighbors are shown by name.
3. Copy `.env.example` to `.env` and fill in the three Clerk values.
4. `npm run bootstrap` starts the services and deploys the backend.
5. Run `npm run dev` and `npx convex dev` in two terminals, then open http://localhost:3000.

Emails are caught by a local inbox at http://localhost:8025. n8n is at http://localhost:5678, and asks you to create a local account on first visit. Do this straight away: until then, anyone who can reach that port can claim it. After editing a workflow file, run `npm run n8n:setup`.

To run the web app in Docker instead of step 5: `docker compose --profile web up -d --build`.
