import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import {
  currentDate,
  rangesOverlap,
  requireDate,
  requireLoanRange,
} from "./lib/dates";
import { appError } from "./lib/errors";
import { authedMutation, authedQuery } from "./lib/functions";
import { limitRequests } from "./lib/limits";
import { notifyBoth } from "./lib/events";
import { activeLoans, conflictsWithLoan, isBlocked } from "./lib/loans";
import {
  changeStatus,
  declinePending,
  openRequest,
  releaseBlockedLoans,
} from "./lib/transitions";
import {
  LIST_LIMIT,
  loanLookup,
  requestActions,
  requestView,
} from "./lib/views";

export const MAX_PENDING_PER_TOOL = 3;

async function requireRequest(
  ctx: MutationCtx,
  requestId: Id<"borrowRequests">,
) {
  const request = await ctx.db.get(requestId);
  if (!request) throw appError("not_found");
  return request;
}

/** For actions only the tool's owner may take. */
async function requireOwnedRequest(
  ctx: MutationCtx,
  requestId: Id<"borrowRequests">,
  userId: Id<"users">,
) {
  const request = await requireRequest(ctx, requestId);
  if (request.ownerId !== userId) throw appError("forbidden");
  return request;
}

export const create = authedMutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string() },
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.archivedAt !== undefined) throw appError("not_found");
    if (tool.ownerId === ctx.user._id) throw appError("own_tool");

    const today = currentDate();
    requireLoanRange(startDate, endDate, today);
    const range = { startDate, endDate };
    if (conflictsWithLoan(await activeLoans(ctx, toolId), range, today)) {
      throw appError("unavailable");
    }

    const pending = await ctx.db
      .query("borrowRequests")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", toolId).eq("status", "pending"),
      )
      .collect();
    const mine = pending.filter((other) => other.borrowerId === ctx.user._id);
    if (mine.some((other) => rangesOverlap(other, range))) {
      throw appError("duplicate_request");
    }
    // Requests whose dates have passed no longer count against the limit.
    if (
      mine.filter((other) => other.endDate >= today).length >=
      MAX_PENDING_PER_TOOL
    ) {
      throw appError("too_many_requests");
    }

    await limitRequests(ctx, ctx.user._id);
    return await openRequest(ctx, {
      toolId,
      ownerId: tool.ownerId,
      borrowerId: ctx.user._id,
      startDate,
      endDate,
    });
  },
});

/** Approves a request and declines the other pending ones it overlaps. */
export const approve = authedMutation({
  args: { requestId: v.id("borrowRequests") },
  handler: async (ctx, { requestId }) => {
    const request = await requireOwnedRequest(ctx, requestId, ctx.user._id);
    if (request.status !== "pending") throw appError("invalid_status");

    const today = currentDate();
    if (request.endDate < today) throw appError("dates_passed");
    const tool = await ctx.db.get(request.toolId);
    if (!tool || tool.archivedAt !== undefined) throw appError("not_found");
    const loans = await activeLoans(ctx, request.toolId);
    if (conflictsWithLoan(loans, request, today)) {
      throw appError("unavailable");
    }

    await changeStatus(ctx, request, "approved");
    await declinePending(
      ctx,
      request.toolId,
      (other) => other._id !== request._id && rangesOverlap(other, request),
    );
  },
});

export const decline = authedMutation({
  args: { requestId: v.id("borrowRequests") },
  handler: async (ctx, { requestId }) => {
    const request = await requireOwnedRequest(ctx, requestId, ctx.user._id);
    if (request.status !== "pending") throw appError("invalid_status");
    await changeStatus(ctx, request, "declined");
  },
});

/**
 * The borrower may withdraw a pending request. Either side may call off an
 * approved loan before it starts, or one that an earlier loan has held up.
 */
export const cancel = authedMutation({
  args: { requestId: v.id("borrowRequests") },
  handler: async (ctx, { requestId }) => {
    const request = await requireRequest(ctx, requestId);
    const isOwner = request.ownerId === ctx.user._id;
    const isBorrower = request.borrowerId === ctx.user._id;
    if (!isOwner && !isBorrower) throw appError("forbidden");
    // An owner turns a pending request away with `decline` instead.
    if (request.status === "pending" && !isBorrower) {
      throw appError("forbidden");
    }
    const today = currentDate();
    const loans = await activeLoans(ctx, request.toolId);
    if (!requestActions(request, loans, ctx.user._id, today).canCancel) {
      throw appError("invalid_status");
    }
    await changeStatus(ctx, request, "cancelled", ctx.user._id);
    if (request.status === "approved") {
      await releaseBlockedLoans(ctx, request.toolId, request.startDate, today);
    }
  },
});

export const markReturned = authedMutation({
  args: { requestId: v.id("borrowRequests") },
  handler: async (ctx, { requestId }) => {
    const request = await requireOwnedRequest(ctx, requestId, ctx.user._id);
    const today = currentDate();
    const loans = await activeLoans(ctx, request.toolId);
    if (!requestActions(request, loans, ctx.user._id, today).canMarkReturned) {
      throw appError("invalid_status");
    }
    await changeStatus(ctx, request, "returned");
    await releaseBlockedLoans(ctx, request.toolId, request.startDate, today);
  },
});

/**
 * Daily: closes blocked loans whose whole period has passed, and tells both
 * people about loans that have just become blocked.
 */
export const sweepBlocked = internalMutation({
  args: {},
  handler: async (ctx) => {
    const today = currentDate();
    const approved = await ctx.db
      .query("borrowRequests")
      .withIndex("by_status_end", (q) => q.eq("status", "approved"))
      .collect();
    for (const request of approved.filter((r) => r.startDate <= today)) {
      const loans = await activeLoans(ctx, request.toolId);
      if (!isBlocked(request, loans, today)) continue;
      if (request.endDate < today) {
        await changeStatus(ctx, request, "unfulfilled");
      } else {
        await notifyBoth(ctx, request, "blocked");
      }
    }
  },
});

/** Each expiry schedules an email, and one mutation can schedule only so many. */
export const EXPIRY_BATCH = 100;

/** Daily: closes requests whose dates passed without an answer. */
export const expirePending = internalMutation({
  args: {},
  handler: async (ctx) => {
    const today = currentDate();
    const stale = await ctx.db
      .query("borrowRequests")
      .withIndex("by_status_end", (q) =>
        q.eq("status", "pending").lt("endDate", today),
      )
      .take(EXPIRY_BATCH);
    for (const request of stale) {
      await changeStatus(ctx, request, "expired");
    }
    if (stale.length === EXPIRY_BATCH) {
      await ctx.scheduler.runAfter(0, internal.requests.expirePending, {});
    }
  },
});

/**
 * The newest requests on one side, plus every open one however old, so that a
 * busy history can never hide a loan that still needs action.
 */
async function requestsFor(
  ctx: QueryCtx,
  side: "borrower" | "owner",
  userId: Id<"users">,
) {
  const recent = () =>
    side === "owner"
      ? ctx.db
          .query("borrowRequests")
          .withIndex("by_owner", (q) => q.eq("ownerId", userId))
      : ctx.db
          .query("borrowRequests")
          .withIndex("by_borrower", (q) => q.eq("borrowerId", userId));
  const open = (status: "pending" | "approved") =>
    side === "owner"
      ? ctx.db
          .query("borrowRequests")
          .withIndex("by_owner_status", (q) =>
            q.eq("ownerId", userId).eq("status", status),
          )
          .collect()
      : ctx.db
          .query("borrowRequests")
          .withIndex("by_borrower_status", (q) =>
            q.eq("borrowerId", userId).eq("status", status),
          )
          .collect();

  const found = [
    ...(await recent().order("desc").take(LIST_LIMIT)),
    ...(await open("pending")),
    ...(await open("approved")),
  ];
  return [...new Map(found.map((r) => [r._id, r])).values()].sort(
    (a, b) => b._creationTime - a._creationTime,
  );
}

function withActions(
  ctx: QueryCtx,
  requests: Doc<"borrowRequests">[],
  viewerId: Id<"users">,
  today: string,
) {
  const loansOf = loanLookup(ctx);
  return Promise.all(
    requests.map(async (request) => {
      const loans = await loansOf(request.toolId);
      return {
        ...(await requestView(ctx, request, loans, today)),
        ...requestActions(request, loans, viewerId, today),
      };
    }),
  );
}

/** Requests the caller made. */
export const listMine = authedQuery({
  args: { today: v.string() },
  handler: async (ctx, args) => {
    const today = requireDate(args.today);
    const requests = await requestsFor(ctx, "borrower", ctx.user._id);
    return await withActions(ctx, requests, ctx.user._id, today);
  },
});

/** Requests for the caller's tools. */
export const listIncoming = authedQuery({
  args: { today: v.string() },
  handler: async (ctx, args) => {
    const today = requireDate(args.today);
    const requests = await requestsFor(ctx, "owner", ctx.user._id);
    return await withActions(ctx, requests, ctx.user._id, today);
  },
});
