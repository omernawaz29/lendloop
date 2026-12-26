/** Records notifications to send and schedules their delivery. */
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { Notice } from "./validators";

export async function findEvent(ctx: MutationCtx, key: string) {
  return await ctx.db
    .query("automationEvents")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
}

/** Does nothing when the key exists, so a change is only ever notified once. */
export async function notify(
  ctx: MutationCtx,
  event: {
    key: string;
    requestId: Id<"borrowRequests">;
    recipientId: Id<"users">;
    notice: Notice;
  },
) {
  if (await findEvent(ctx, event.key)) return;
  const eventId = await ctx.db.insert("automationEvents", {
    ...event,
    kind: "request_notification",
    delivery: "queued",
    attempts: 0,
  });
  await ctx.scheduler.runAfter(0, internal.delivery.deliver, { eventId });
}

/** A failed reminder stops mattering once a newer one or the loan replaces it. */
export async function dropFailedReminders(
  ctx: MutationCtx,
  requestId: Id<"borrowRequests">,
) {
  const events = await ctx.db
    .query("automationEvents")
    .withIndex("by_request", (q) => q.eq("requestId", requestId))
    .collect();
  for (const event of events) {
    if (event.kind === "overdue_reminder" && event.delivery === "failed") {
      await ctx.db.patch(event._id, { delivery: "skipped" });
    }
  }
}

/** For changes that concern the owner and the borrower alike. */
export async function notifyBoth(
  ctx: MutationCtx,
  request: Doc<"borrowRequests">,
  notice: "blocked" | "unfulfilled" | "removed",
) {
  const prefix =
    notice === "blocked"
      ? `blocked:${request._id}`
      : `request:${request._id}:${notice}`;
  for (const [side, recipientId] of [
    ["owner", request.ownerId],
    ["borrower", request.borrowerId],
  ] as const) {
    await notify(ctx, {
      key: `${prefix}:${side}`,
      requestId: request._id,
      recipientId,
      notice,
    });
  }
}
