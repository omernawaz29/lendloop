/**
 * The only places a borrow request is created or changes status, so anything
 * that must happen on every change has a single home.
 */
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { dropFailedReminders, notify, notifyBoth } from "./events";
import { activeLoans, isBlocked } from "./loans";
import type { RequestStatus } from "./validators";

export async function openRequest(
  ctx: MutationCtx,
  request: {
    toolId: Id<"tools">;
    ownerId: Id<"users">;
    borrowerId: Id<"users">;
    startDate: string;
    endDate: string;
  },
) {
  const requestId = await ctx.db.insert("borrowRequests", {
    ...request,
    status: "pending",
  });
  await notify(ctx, {
    key: `request:${requestId}:pending`,
    requestId,
    recipientId: request.ownerId,
    notice: "pending",
  });
  return requestId;
}

export async function changeStatus(
  ctx: MutationCtx,
  request: Doc<"borrowRequests">,
  status: Exclude<RequestStatus, "pending">,
  /** Who cancelled, so that the other party is the one told. */
  actorId?: Id<"users">,
) {
  const now = Date.now();
  await ctx.db.patch(
    request._id,
    status === "returned"
      ? { status, returnedAt: now }
      : { status, decidedAt: now },
  );

  if (status !== "approved") await dropFailedReminders(ctx, request._id);

  if (status === "unfulfilled") {
    await notifyBoth(ctx, request, status);
    return;
  }
  await notify(ctx, {
    key: `request:${request._id}:${status}`,
    requestId: request._id,
    recipientId:
      status === "cancelled" && actorId !== request.ownerId
        ? request.ownerId
        : request.borrowerId,
    notice: status,
  });
}

/**
 * Call after a loan stops occupying its tool. Later loans that were waiting on
 * it either lose their chance, if their whole period has passed, or go ahead
 * late and stay cancellable.
 */
export async function releaseBlockedLoans(
  ctx: MutationCtx,
  toolId: Id<"tools">,
  freedStartDate: string,
  today: string,
) {
  let loans = await activeLoans(ctx, toolId);
  const waiting = loans
    .filter(
      (loan) => loan.startDate > freedStartDate && loan.startDate <= today,
    )
    .sort((a, b) => a.startDate.localeCompare(b.startDate));

  for (const loan of waiting) {
    // Still behind another loan that is out.
    if (isBlocked(loan, loans, today)) continue;
    if (loan.endDate < today) {
      await changeStatus(ctx, loan, "unfulfilled");
      loans = loans.filter((other) => other._id !== loan._id);
    } else {
      await ctx.db.patch(loan._id, { heldUpAt: Date.now() });
      await notify(ctx, {
        key: `ready:${loan._id}`,
        requestId: loan._id,
        recipientId: loan.borrowerId,
        notice: "ready",
      });
    }
  }
}

/**
 * For a listing removed by an admin: cancels the loans whose tool has not been
 * handed over, and tells both sides. A loan under way stays open until the
 * owner marks it returned.
 */
export async function cancelForRemoval(
  ctx: MutationCtx,
  toolId: Id<"tools">,
  today: string,
) {
  const loans = await activeLoans(ctx, toolId);
  // Decided before any change, since cancelling one can unblock another.
  const waiting = loans.filter(
    (loan) => loan.startDate > today || isBlocked(loan, loans, today),
  );
  for (const loan of waiting) {
    await ctx.db.patch(loan._id, {
      status: "cancelled",
      decidedAt: Date.now(),
    });
    await dropFailedReminders(ctx, loan._id);
    await notifyBoth(ctx, loan, "removed");
  }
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
