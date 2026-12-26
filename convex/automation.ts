/** The delivery queue: claiming, results, retries and the overdue list. */
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { currentDate, dayCount } from "./lib/dates";
import { appError } from "./lib/errors";
import { dropFailedReminders, findEvent } from "./lib/events";
import { adminMutation, adminQuery } from "./lib/functions";
import { activeLoans, isBlocked, isOverdue } from "./lib/loans";
import type { Notice } from "./lib/validators";
import { plainText } from "./lib/text";
import { userName } from "./lib/views";

/** A claim older than this belongs to a run that died. */
export const CLAIM_EXPIRY_MS = 10 * 60_000;
/** Waits between attempts; the attempt after the last wait is the final one. */
export const RETRY_MINUTES = [1, 5, 15, 60];

const reminderKey = (requestId: Id<"borrowRequests">, date: string) =>
  `reminder:${requestId}:${date}`;

const isClaimed = (event: Doc<"automationEvents">) =>
  event.delivery === "claimed" &&
  Date.now() - (event.claimedAt ?? 0) < CLAIM_EXPIRY_MS;

/** Overdue loans that have had no reminder today and have none in progress. */
export const overdue = internalQuery({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    const ended = await ctx.db
      .query("borrowRequests")
      .withIndex("by_status_end", (q) =>
        q.eq("status", "approved").lt("endDate", today),
      )
      .collect();

    const items = [];
    for (const request of ended) {
      const loans = await activeLoans(ctx, request.toolId);
      if (!isOverdue(request, loans, today)) continue;
      const key = reminderKey(request._id, today);
      const event = await ctx.db
        .query("automationEvents")
        .withIndex("by_key", (q) => q.eq("key", key))
        .unique();
      if (event && (event.delivery === "sent" || isClaimed(event))) continue;

      const borrower = await ctx.db.get(request.borrowerId);
      if (!borrower) continue;
      const tool = await ctx.db.get(request.toolId);
      items.push({
        key,
        toolName: plainText(tool?.name ?? "") || "a tool",
        endDate: request.endDate,
        daysOverdue: dayCount(request.endDate, today) - 1,
        recipientName: plainText(borrower.name) || "Neighbor",
        recipientEmail: borrower.email,
      });
    }
    return items;
  },
});

/** Creates today's reminder event, if the key names a loan that is overdue. */
async function createReminder(ctx: MutationCtx, key: string) {
  const [kind, id, date] = key.split(":");
  const today = currentDate();
  if (kind !== "reminder" || date !== today) return null;
  const requestId = ctx.db.normalizeId("borrowRequests", id);
  const request = requestId && (await ctx.db.get(requestId));
  if (!request) return null;
  const loans = await activeLoans(ctx, request.toolId);
  if (!isOverdue(request, loans, today)) return null;

  await dropFailedReminders(ctx, request._id);
  const eventId = await ctx.db.insert("automationEvents", {
    key,
    kind: "overdue_reminder",
    requestId: request._id,
    recipientId: request.borrowerId,
    reminderDate: today,
    delivery: "queued",
    attempts: 0,
  });
  return await ctx.db.get(eventId);
}

/** Reserves an event before it is sent, so two runs cannot both send it. */
export const claim = internalMutation({
  args: { key: v.string(), runId: v.optional(v.string()) },
  handler: async (ctx, { key, runId }) => {
    const event =
      (await findEvent(ctx, key)) ?? (await createReminder(ctx, key));
    if (!event) return { claimed: false, reason: "not_found" as const };
    if (event.delivery === "sent") {
      return { claimed: false, reason: "sent" as const };
    }
    if (event.delivery === "skipped") {
      return { claimed: false, reason: "skipped" as const };
    }
    // A run whose reply was lost asks again; that is not a second sender.
    const ownClaim = runId !== undefined && event.claimedBy === runId;
    if (isClaimed(event) && !ownClaim) {
      return { claimed: false, reason: "in_progress" as const };
    }
    await ctx.db.patch(event._id, {
      delivery: "claimed",
      claimedAt: Date.now(),
      claimedBy: runId,
    });
    return { claimed: true };
  },
});

async function markSent(ctx: MutationCtx, event: Doc<"automationEvents">) {
  if (event.delivery === "sent") return;
  await ctx.db.patch(event._id, {
    delivery: "sent",
    sentAt: Date.now(),
    lastError: undefined,
  });
}

/** What n8n reports after trying to send. A success is never overwritten. */
export const reportResult = internalMutation({
  args: { key: v.string(), ok: v.boolean(), error: v.optional(v.string()) },
  handler: async (ctx, { key, ok, error }) => {
    const event = await findEvent(ctx, key);
    if (!event) return null;
    if (ok) {
      await markSent(ctx, event);
      return { delivery: "sent" as const };
    }
    if (event.delivery !== "claimed") return { delivery: event.delivery };
    // Convex retries notifications. A reminder waits for the next run, unless
    // the loan has closed in the meantime.
    const request = await ctx.db.get(event.requestId);
    const delivery =
      event.kind === "request_notification"
        ? ("queued" as const)
        : request?.status === "approved"
          ? ("failed" as const)
          : ("skipped" as const);
    await ctx.db.patch(event._id, {
      delivery,
      lastError: error?.slice(0, 500),
    });
    return { delivery };
  },
});

/** Whether what a notification says about its request still holds. */
async function isCurrent(
  ctx: MutationCtx,
  request: Doc<"borrowRequests">,
  notice: Notice,
) {
  if (notice === "removed") return request.status === "cancelled";
  if (notice !== "blocked" && notice !== "ready") {
    return request.status === notice;
  }
  if (request.status !== "approved") return false;
  const today = currentDate();
  const loans = await activeLoans(ctx, request.toolId);
  const blocked = isBlocked(request, loans, today);
  // "Ready" promises remaining days, so it lapses with the loan period.
  return notice === "blocked" ? blocked : !blocked && request.endDate >= today;
}

/**
 * Starts a delivery attempt. Returns everything the webhook needs, and no
 * more, or null when nothing is to be sent. An outdated event is closed.
 */
export const prepare = internalMutation({
  args: { eventId: v.id("automationEvents") },
  handler: async (ctx, { eventId }) => {
    const event = await ctx.db.get(eventId);
    if (!event?.notice || event.delivery === "sent") return null;
    const request = await ctx.db.get(event.requestId);
    const recipient = await ctx.db.get(event.recipientId);
    if (!request || !recipient) return null;
    if (!(await isCurrent(ctx, request, event.notice))) {
      await ctx.db.patch(eventId, { delivery: "skipped" });
      return null;
    }
    // Whatever is recorded from here on belongs to this attempt.
    await ctx.db.patch(eventId, { lastError: undefined });
    const toOwner = event.recipientId === request.ownerId;
    const tool = await ctx.db.get(request.toolId);
    return {
      key: event.key,
      status: event.notice,
      toolName: plainText(tool?.name ?? "") || "a tool",
      startDate: request.startDate,
      endDate: request.endDate,
      recipientName: plainText(recipient.name) || "Neighbor",
      recipientEmail: recipient.email,
      recipientRole: toOwner ? "owner" : "borrower",
      otherPartyName:
        plainText(
          await userName(ctx, toOwner ? request.borrowerId : request.ownerId),
        ) || "Neighbor",
    };
  },
});

/** Called when the webhook answered with success. */
export const delivered = internalMutation({
  args: { eventId: v.id("automationEvents") },
  handler: async (ctx, { eventId }) => {
    const event = await ctx.db.get(eventId);
    if (event) await markSent(ctx, event);
  },
});

/** Schedules the next attempt, or gives up and leaves the event for an admin. */
export const deliveryFailed = internalMutation({
  args: { eventId: v.id("automationEvents"), error: v.string() },
  handler: async (ctx, { eventId, error }) => {
    const event = await ctx.db.get(eventId);
    if (!event) return;
    if (event.delivery === "sent" || event.delivery === "skipped") return;
    const attempts = event.attempts + 1;
    const wait = RETRY_MINUTES[attempts - 1];
    await ctx.db.patch(eventId, {
      attempts,
      // Keep a claim that is still live: n8n may yet send and report.
      delivery:
        wait === undefined ? "failed" : isClaimed(event) ? "claimed" : "queued",
      // n8n's own reason says more than the webhook's status code.
      lastError: event.lastError ?? error.slice(0, 500),
    });
    if (wait !== undefined) {
      await ctx.scheduler.runAfter(wait * 60_000, internal.delivery.deliver, {
        eventId,
      });
    }
  },
});

export const recordError = internalMutation({
  args: {
    executionId: v.string(),
    workflow: v.string(),
    node: v.string(),
    message: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("automationErrors")
      .withIndex("by_execution", (q) => q.eq("executionId", args.executionId))
      .unique();
    if (existing) return { recorded: false };
    await ctx.db.insert("automationErrors", {
      ...args,
      message: args.message.slice(0, 1000),
    });
    return { recorded: true };
  },
});

async function failedView(ctx: QueryCtx, event: Doc<"automationEvents">) {
  const request = await ctx.db.get(event.requestId);
  const tool = request && (await ctx.db.get(request.toolId));
  return {
    id: event._id,
    kind: event.kind,
    notice: event.notice,
    toolName: tool?.name ?? "Removed tool",
    recipientName: await userName(ctx, event.recipientId),
    attempts: event.attempts,
    lastError: event.lastError,
    createdAt: event._creationTime,
  };
}

/** For admins: events that gave up, and workflow runs that failed. */
export const failures = adminQuery({
  args: {},
  handler: async (ctx) => {
    const events = await ctx.db
      .query("automationEvents")
      .withIndex("by_delivery", (q) => q.eq("delivery", "failed"))
      .order("desc")
      .take(50);
    const errors = await ctx.db
      .query("automationErrors")
      .order("desc")
      .take(20);
    return {
      events: await Promise.all(events.map((e) => failedView(ctx, e))),
      errors: errors.map((error) => ({
        id: error._id,
        workflow: error.workflow,
        node: error.node,
        message: error.message,
        createdAt: error._creationTime,
      })),
    };
  },
});

/** Reminders are not retried here: the next daily run picks them up. */
export const retry = adminMutation({
  args: { eventId: v.id("automationEvents") },
  handler: async (ctx, { eventId }) => {
    const event = await ctx.db.get(eventId);
    if (!event) throw appError("not_found");
    if (event.delivery !== "failed" || event.kind !== "request_notification") {
      throw appError("invalid_status");
    }
    await ctx.db.patch(eventId, { delivery: "queued", attempts: 0 });
    await ctx.scheduler.runAfter(0, internal.delivery.deliver, { eventId });
  },
});
