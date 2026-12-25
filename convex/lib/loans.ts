/** Rules about approved, unreturned loans. */
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { rangesOverlap } from "./dates";

type Range = { startDate: string; endDate: string };

export function isOverdue(
  request: Pick<Doc<"borrowRequests">, "status" | "endDate">,
  today: string,
) {
  return request.status === "approved" && request.endDate < today;
}

/**
 * Approved, unreturned loans of one tool. Read in full because conflict checks
 * must see every one; approved loans cannot overlap, so the set stays small.
 */
export function activeLoans(ctx: QueryCtx, toolId: Id<"tools">) {
  return ctx.db
    .query("borrowRequests")
    .withIndex("by_tool_status", (q) =>
      q.eq("toolId", toolId).eq("status", "approved"),
    )
    .collect();
}

/** An overdue loan occupies its tool until it is returned. */
export function conflictsWithLoan(
  loans: Doc<"borrowRequests">[],
  range: Range,
  today: string,
) {
  return loans.some((loan) =>
    rangesOverlap(range, {
      startDate: loan.startDate,
      endDate: loan.endDate < today ? "9999-12-31" : loan.endDate,
    }),
  );
}

export type Availability = "available" | "reserved" | "on_loan";

export function availability(
  loans: Doc<"borrowRequests">[],
  today: string,
): Availability {
  if (loans.some((loan) => loan.startDate <= today)) return "on_loan";
  return loans.length > 0 ? "reserved" : "available";
}
