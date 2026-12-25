/** Rules about approved, unreturned loans. */
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { rangesOverlap } from "./dates";

type Range = { startDate: string; endDate: string };

type Loan = Doc<"borrowRequests">;

/**
 * An approved loan is blocked once its start date arrives while an earlier loan
 * of the same tool is still out, so the tool cannot be handed over.
 */
export function isBlocked(request: Loan, loans: Loan[], today: string) {
  return (
    request.status === "approved" &&
    request.startDate <= today &&
    loans.some((other) => other.startDate < request.startDate)
  );
}

/** A blocked loan is never overdue: its borrower does not have the tool. */
export function isOverdue(request: Loan, loans: Loan[], today: string) {
  return (
    request.status === "approved" &&
    request.endDate < today &&
    !isBlocked(request, loans, today)
  );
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
