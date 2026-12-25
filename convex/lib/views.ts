/** Explicit client-facing shapes. Raw documents and emails are never returned. */
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { isOverdue } from "./loans";

export const LIST_LIMIT = 200;

export async function userName(ctx: QueryCtx, userId: Id<"users">) {
  return (await ctx.db.get(userId))?.name ?? "Neighbor";
}

export async function requestView(
  ctx: QueryCtx,
  request: Doc<"borrowRequests">,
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
    overdue: isOverdue(request, today),
  };
}

/** What the owner or borrower may do next, so clients need not repeat rules. */
export function requestActions(
  request: Doc<"borrowRequests">,
  viewerId: Id<"users">,
  today: string,
) {
  const isOwner = request.ownerId === viewerId;
  const isBorrower = request.borrowerId === viewerId;
  const pending = request.status === "pending";
  const approved = request.status === "approved";
  const upcoming = approved && request.startDate > today;
  return {
    canApprove: isOwner && pending && request.endDate >= today,
    canDecline: isOwner && pending,
    canCancel:
      (isBorrower && pending) || ((isOwner || isBorrower) && upcoming),
    canMarkReturned: isOwner && approved && !upcoming,
  };
}
