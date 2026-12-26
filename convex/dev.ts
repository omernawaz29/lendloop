/** Helpers for local testing. They refuse to run unless switched on. */
import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { requireDate } from "./lib/dates";

/** Moves a loan's dates into the past, to exercise overdue reminders. */
export const backdateLoan = internalMutation({
  args: {
    requestId: v.id("borrowRequests"),
    startDate: v.string(),
    endDate: v.string(),
  },
  handler: async (ctx, { requestId, startDate, endDate }) => {
    if (process.env.ALLOW_DEV_TOOLS !== "true") {
      throw new Error("ALLOW_DEV_TOOLS is not set on this deployment");
    }
    requireDate(startDate);
    requireDate(endDate);
    await ctx.db.patch(requestId, { startDate, endDate });
  },
});
