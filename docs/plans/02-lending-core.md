# Phase 2: Lending core

**Goal:** all lending rules in spec sections 3 and 4, enforced and tested in Convex.

## Modules

| File | Content |
|---|---|
| `convex/lib/dates.ts` | Parse and validate `YYYY-MM-DD`, today in UTC, range overlap, overdue |
| `convex/lib/validators.ts` | Shared category, condition and status validators |
| `convex/lib/availability.ts` | Derive on loan, reserved or available |
| `convex/tools.ts` | `listPublic`, `list`, `listMine`, `create`, `update`, `remove` |
| `convex/requests.ts` | `create`, `cancel`, `approve`, `decline`, `markReturned`, `listMine`, `listIncoming` |
| `convex/admin.ts` | `listLoans`, `listUsers`, `setTrustedLender` |

## Notes

- Ownership checks sit at the top of each mutation, before any other read of the target's data.
- Status transitions go through one helper, so phase 4 adds notification events in a single place.
- `approve` does the conflict check and the overlapping declines in one mutation.
- Queries return explicit view objects, never raw documents.
- Errors use `ConvexError` with a stable code that the UI can translate.
- Lists use indexes and are bounded.

## Tests

- Every function as anonymous, unrelated user, owner, borrower and admin
- Date rules: past start, reversed range, 30 and 31 days, shared boundary day, adjacent ranges
- Approval declines only overlapping pending requests
- An overdue loan blocks new approvals until returned
- Invalid status transitions are rejected
- Removal as owner and as admin, with and without an active loan
- `listPublic` returns exactly `name` and `category`, and omits removed and on-loan tools

## Commits

1. Date and availability helpers
2. Tool functions
3. Request functions
4. Admin functions

## Done when

The permission table and domain rules each have a passing test.
