import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { appError } from "./lib/errors";
import { findCurrentUser } from "./lib/functions";
import { plainText, truncate } from "./lib/text";
import { NAME_MAX, role } from "./lib/validators";

const displayName = (value: string | undefined) =>
  truncate(plainText(value ?? ""), NAME_MAX).trim();

/**
 * Creates or refreshes the caller's profile from the verified token. Never
 * changes the role or the Trusted Lender flag of an existing user.
 */
export const store = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw appError("unauthenticated");
    if (!identity.email) {
      throw appError("profile_incomplete");
    }

    const profile = {
      name:
        displayName(identity.name) ||
        displayName(identity.nickname) ||
        "Neighbor",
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
      throw appError(
        users.length === 0 ? "user_not_found" : "email_not_unique",
      );
    }
    await ctx.db.patch(users[0]._id, { role: args.role });
  },
});
