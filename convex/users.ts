import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { findCurrentUser } from "./lib/functions";
import { role } from "./lib/validators";

/**
 * Creates or refreshes the caller's profile from the verified token. Never
 * changes the role or the Trusted Lender flag of an existing user.
 */
export const store = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError({ code: "unauthenticated" });
    if (!identity.email) {
      throw new ConvexError({ code: "profile_incomplete" });
    }

    const profile = {
      name:
        identity.name?.trim() || identity.nickname?.trim() || "Neighbor",
      email: identity.email,
    };
    const existing = await findCurrentUser(ctx);
    if (existing) {
      await ctx.db.patch(existing._id, profile);
      return existing._id;
    }
    return await ctx.db.insert("users", {
      ...profile,
      tokenIdentifier: identity.tokenIdentifier,
      role: "user",
      trustedLender: false,
    });
  },
});

/** The caller's own profile, or null when signed out or not yet stored. */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await findCurrentUser(ctx);
    if (!user) return null;
    return {
      name: user.name,
      role: user.role,
      trustedLender: user.trustedLender,
    };
  },
});

/** Command line only: `npx convex run users:setRole`. */
export const setRole = internalMutation({
  args: { email: v.string(), role },
  handler: async (ctx, args) => {
    const users = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .take(2);
    if (users.length !== 1) {
      throw new ConvexError({
        code: users.length === 0 ? "user_not_found" : "email_not_unique",
      });
    }
    await ctx.db.patch(users[0]._id, { role: args.role });
  },
});
