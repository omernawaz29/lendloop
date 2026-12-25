/**
 * The only places a borrow request is created or changes status, so anything
 * that must happen on every change has a single home.
 */
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { RequestStatus } from "./validators";

export function openRequest(
  ctx: MutationCtx,
  request: {
    toolId: Id<"tools">;
    ownerId: Id<"users">;
    borrowerId: Id<"users">;
    startDate: string;
    endDate: string;
  },
) {
  return ctx.db.insert("borrowRequests", { ...request, status: "pending" });
}

export async function changeStatus(
  ctx: MutationCtx,
  request: Doc<"borrowRequests">,
  status: Exclude<RequestStatus, "pending">,
) {
  const now = Date.now();
  await ctx.db.patch(
    request._id,
    status === "returned"
      ? { status, returnedAt: now }
      : { status, decidedAt: now },
  );
}

export async function declinePending(
  ctx: MutationCtx,
  toolId: Id<"tools">,
  matches: (request: Doc<"borrowRequests">) => boolean = () => true,
) {
  const pending = await ctx.db
    .query("borrowRequests")
    .withIndex("by_tool_status", (q) =>
      q.eq("toolId", toolId).eq("status", "pending"),
    )
    .collect();
  for (const request of pending.filter(matches)) {
    await changeStatus(ctx, request, "declined");
  }
}
