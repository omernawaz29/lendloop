import { v } from "convex/values";
import { requireDate } from "./lib/dates";
import { appError } from "./lib/errors";
import { adminMutation, adminQuery } from "./lib/functions";
import { LIST_LIMIT, loanLookup, requestView } from "./lib/views";

/** All current loans, and the most recent finished ones. */
export const listLoans = adminQuery({
  args: { today: v.string() },
  handler: async (ctx, args) => {
    const today = requireDate(args.today);
    const withStatus = (status: "approved" | "returned" | "unfulfilled") =>
      ctx.db
        .query("borrowRequests")
        .withIndex("by_status_end", (q) => q.eq("status", status))
        .order("desc");

    const loans = [
      ...(await withStatus("approved").collect()),
      ...(await withStatus("returned").take(LIST_LIMIT)),
      ...(await withStatus("unfulfilled").take(LIST_LIMIT)),
    ];
    const loansOf = loanLookup(ctx);
    return await Promise.all(
      loans.map(async (loan) =>
        requestView(ctx, loan, await loansOf(loan.toolId), today),
      ),
    );
  },
});

export const listUsers = adminQuery({
  args: {},
  handler: async (ctx) => {
    const users = await ctx.db.query("users").take(LIST_LIMIT);
    return users.map((user) => ({
      id: user._id,
      name: user.name,
      role: user.role,
      trustedLender: user.trustedLender,
    }));
  },
});

export const setTrustedLender = adminMutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, { userId, trusted }) => {
    if (!(await ctx.db.get(userId))) throw appError("not_found");
    await ctx.db.patch(userId, { trustedLender: trusted });
  },
});
