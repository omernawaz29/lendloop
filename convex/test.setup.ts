/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

const modules = import.meta.glob([
  "./**/*.{js,ts}",
  "!./**/*.{test,setup,d}.ts",
]);

export const TODAY = "2027-03-10";
export const FIRST_PAGE = { paginationOpts: { numItems: 50, cursor: null } };

export function useFixedClock() {
  // Faking timers too keeps scheduled deliveries from running unasked.
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
}

/** An owner, two other users and an admin, plus one listed drill. */
export async function setupWorld() {
  const t = convexTest(schema, modules);

  async function join(name: string) {
    const caller = t.withIdentity({
      tokenIdentifier: `clerk|${name}`,
      name,
      email: `${name.toLowerCase()}@example.com`,
    });
    const id = await caller.mutation(api.users.store, {});
    return Object.assign(caller, { id });
  }

  const owner = await join("Olive");
  const borrower = await join("Ben");
  const other = await join("Cara");
  const admin = await join("Ada");
  await t.mutation(internal.users.setRole, {
    email: "ada@example.com",
    role: "admin",
  });

  const toolId = await owner.mutation(api.tools.create, {
    name: "Drill",
    category: "power_tools",
    condition: "good",
    description: "Cordless drill with two batteries.",
  });

  const request = (
    startDate: string,
    endDate: string,
    by: typeof borrower = borrower,
    tool: Id<"tools"> = toolId,
  ) => by.mutation(api.requests.create, { toolId: tool, startDate, endDate });

  const statusOf = (requestId: Id<"borrowRequests">) =>
    t.run(async (ctx) => (await ctx.db.get(requestId))?.status);

  return { t, owner, borrower, other, admin, toolId, request, statusOf };
}
