/**
 * Caps how fast one account can create records, counted from the records
 * themselves, so cancelling or removing them does not reset the count.
 */
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { appError } from "./errors";

export const REQUESTS_PER_HOUR = 10;
export const LISTINGS_PER_DAY = 20;

const HOUR_MS = 3_600_000;

/** Local test runs create far more than a person would. Off unless set. */
const switchedOff = () => process.env.ALLOW_DEV_TOOLS === "true";

export async function limitRequests(ctx: MutationCtx, userId: Id<"users">) {
  const newest = await ctx.db
    .query("borrowRequests")
    .withIndex("by_borrower", (q) => q.eq("borrowerId", userId))
    .order("desc")
    .take(REQUESTS_PER_HOUR);
  const oldest = newest[REQUESTS_PER_HOUR - 1];
  if (!switchedOff() && oldest && Date.now() - oldest._creationTime < HOUR_MS) {
    throw appError("request_limit");
  }
}

export async function limitListings(ctx: MutationCtx, userId: Id<"users">) {
  const newest = await ctx.db
    .query("tools")
    .withIndex("by_creator", (q) => q.eq("ownerId", userId))
    .order("desc")
    .take(LISTINGS_PER_DAY);
  const oldest = newest[LISTINGS_PER_DAY - 1];
  if (
    !switchedOff() &&
    oldest &&
    Date.now() - oldest._creationTime < 24 * HOUR_MS
  ) {
    throw appError("listing_limit");
  }
}
