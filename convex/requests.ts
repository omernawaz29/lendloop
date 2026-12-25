import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import {
  currentDate,
  rangesOverlap,
  requireDate,
  requireLoanRange,
} from "./lib/dates";
import { appError } from "./lib/errors";
import { authedMutation, authedQuery } from "./lib/functions";
import { activeLoans, conflictsWithLoan } from "./lib/loans";
import { changeStatus, declinePending, openRequest } from "./lib/transitions";
import { LIST_LIMIT, requestActions, requestView } from "./lib/views";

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
    if (
      pending.some(
        (other) =>
          other.borrowerId === ctx.user._id && rangesOverlap(other, range),
      )
    ) {
      throw appError("duplicate_request");
    }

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
 * approved loan before its start date.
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
    if (!requestActions(request, ctx.user._id, currentDate()).canCancel) {
      throw appError("invalid_status");
    }
    await changeStatus(ctx, request, "cancelled");
  },
});

export const markReturned = authedMutation({
  args: { requestId: v.id("borrowRequests") },
  handler: async (ctx, { requestId }) => {
    const request = await requireOwnedRequest(ctx, requestId, ctx.user._id);
    if (!requestActions(request, ctx.user._id, currentDate()).canMarkReturned) {
      throw appError("invalid_status");
    }
    await changeStatus(ctx, request, "returned");
  },
});

function withActions(
  ctx: QueryCtx,
  requests: Doc<"borrowRequests">[],
  viewerId: Id<"users">,
  today: string,
) {
  return Promise.all(
    requests.map(async (request) => ({
      ...(await requestView(ctx, request, today)),
      ...requestActions(request, viewerId, today),
    })),
  );
}

/** Requests the caller made. */
export const listMine = authedQuery({
  args: { today: v.string() },
  handler: async (ctx, args) => {
    const today = requireDate(args.today);
    const requests = await ctx.db
      .query("borrowRequests")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", ctx.user._id))
      .order("desc")
      .take(LIST_LIMIT);
    return await withActions(ctx, requests, ctx.user._id, today);
  },
});

/** Requests for the caller's tools. */
export const listIncoming = authedQuery({
  args: { today: v.string() },
  handler: async (ctx, args) => {
    const today = requireDate(args.today);
    const requests = await ctx.db
      .query("borrowRequests")
      .withIndex("by_owner", (q) => q.eq("ownerId", ctx.user._id))
      .order("desc")
      .take(LIST_LIMIT);
    return await withActions(ctx, requests, ctx.user._id, today);
  },
});
