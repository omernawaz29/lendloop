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

/** For changes that concern the owner and the borrower alike. */
export async function notifyBoth(
  ctx: MutationCtx,
  request: Doc<"borrowRequests">,
  notice: "blocked" | "unfulfilled",
) {
  const prefix =
    notice === "blocked"
      ? `blocked:${request._id}`
      : `request:${request._id}:unfulfilled`;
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
