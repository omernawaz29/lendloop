/** Explicit client-facing shapes. Raw documents and emails are never returned. */
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import {
  activeLoans,
  conflictsWithLoan,
  isBlocked,
  isOverdue,
} from "./loans";

export const LIST_LIMIT = 200;

export async function userName(ctx: QueryCtx, userId: Id<"users">) {
  return (await ctx.db.get(userId))?.name ?? "Neighbor";
}

/** The latest automated emails about a request, newest first. */
async function activityOf(ctx: QueryCtx, requestId: Id<"borrowRequests">) {
  const events = await ctx.db
    .query("automationEvents")
    .withIndex("by_request", (q) => q.eq("requestId", requestId))
    .order("desc")
    .take(5);
  return await Promise.all(
    events.map(async (event) => ({
      id: event._id,
      kind: event.kind,
      notice: event.notice,
      delivery: event.delivery,
      recipientName: await userName(ctx, event.recipientId),
      at: event.sentAt ?? event._creationTime,
    })),
  );
}

/** Reads each tool's active loans once per query. */
export function loanLookup(ctx: QueryCtx) {
  const cache = new Map<Id<"tools">, ReturnType<typeof activeLoans>>();
  return (toolId: Id<"tools">) => {
    let loans = cache.get(toolId);
    if (!loans) cache.set(toolId, (loans = activeLoans(ctx, toolId)));
    return loans;
  };
}

export async function requestView(
  ctx: QueryCtx,
  request: Doc<"borrowRequests">,
  loans: Doc<"borrowRequests">[],
  today: string,
) {
  const tool = await ctx.db.get(request.toolId);
  return {
    id: request._id,
    toolId: request.toolId,
    toolName: tool?.name ?? "Removed tool",
    toolRemoved: !tool || tool.archivedAt !== undefined,
    ownerName: await userName(ctx, request.ownerId),
    borrowerName: await userName(ctx, request.borrowerId),
    startDate: request.startDate,
    endDate: request.endDate,
    status: request.status,
    blocked: isBlocked(request, loans, today),
    overdue: isOverdue(request, loans, today),
    activity: await activityOf(ctx, request._id),
  };
}

/** What the owner or borrower may do next, so clients need not repeat rules. */
export function requestActions(
  request: Doc<"borrowRequests">,
  loans: Doc<"borrowRequests">[],
  viewerId: Id<"users">,
  today: string,
) {
  const isOwner = request.ownerId === viewerId;
  const isBorrower = request.borrowerId === viewerId;
  const pending = request.status === "pending";
  const approved = request.status === "approved";
  const upcoming = approved && request.startDate > today;
  const blocked = isBlocked(request, loans, today);
  // Once a late-starting loan is overdue, the borrower may have the tool, so
  // only the owner can close it.
  const heldUp =
    approved &&
    request.heldUpAt !== undefined &&
    (isOwner || request.endDate >= today);
  return {
    canApprove:
      isOwner &&
      pending &&
      request.endDate >= today &&
      !conflictsWithLoan(loans, request, today),
    canDecline: isOwner && pending,
    canCancel:
      (isBorrower && pending) ||
      ((isOwner || isBorrower) && (upcoming || blocked || heldUp)),
    canMarkReturned: isOwner && approved && !upcoming && !blocked,
  };
}
