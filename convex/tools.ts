import { v, type ObjectType } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { query, type MutationCtx } from "./_generated/server";
import { requireDate, requireNearToday } from "./lib/dates";
import { appError } from "./lib/errors";
import { authedMutation, authedQuery } from "./lib/functions";
import { activeLoans, availability } from "./lib/loans";
import { declinePending } from "./lib/transitions";
import { category, condition } from "./lib/validators";
import { LIST_LIMIT } from "./lib/views";

const details = {
  name: v.string(),
  category,
  condition,
  description: v.string(),
};

function cleanDetails(input: ObjectType<typeof details>) {
  const name = input.name.trim();
  const description = input.description.trim();
  if (name.length < 1 || name.length > 80) throw appError("invalid_name");
  if (description.length < 1 || description.length > 500) {
    throw appError("invalid_description");
  }
  return {
    name,
    description,
    category: input.category,
    condition: input.condition,
  };
}

async function requireListedTool(ctx: MutationCtx, toolId: Id<"tools">) {
  const tool = await ctx.db.get(toolId);
  if (!tool || tool.archivedAt !== undefined) throw appError("not_found");
  return tool;
}

/** The only unauthenticated listing: name and category, nothing else. */
export const listPublic = query({
  args: { today: v.string() },
  handler: async (ctx, args) => {
    const today = requireNearToday(args.today);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_archived_category", (q) => q.eq("archivedAt", undefined))
      .take(LIST_LIMIT);

    const listed = [];
    for (const tool of tools) {
      const loans = await activeLoans(ctx, tool._id);
      if (availability(loans, today) !== "on_loan") {
        listed.push({ name: tool.name, category: tool.category });
      }
    }
    return listed;
  },
});

export const list = authedQuery({
  args: { today: v.string(), category: v.optional(category) },
  handler: async (ctx, args) => {
    const today = requireDate(args.today);
    const wanted = args.category;
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_archived_category", (q) => {
        const listed = q.eq("archivedAt", undefined);
        return wanted ? listed.eq("category", wanted) : listed;
      })
      .take(LIST_LIMIT);

    return await Promise.all(
      tools.map(async (tool) => {
        const owner = await ctx.db.get(tool.ownerId);
        return {
          id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          ownerName: owner?.name ?? "Neighbor",
          ownerTrusted: owner?.trustedLender ?? false,
          isMine: tool.ownerId === ctx.user._id,
          availability: availability(await activeLoans(ctx, tool._id), today),
        };
      }),
    );
  },
});

export const listMine = authedQuery({
  args: { today: v.string() },
  handler: async (ctx, args) => {
    const today = requireDate(args.today);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) =>
        q.eq("ownerId", ctx.user._id).eq("archivedAt", undefined),
      )
      .order("desc")
      .take(LIST_LIMIT);

    return await Promise.all(
      tools.map(async (tool) => ({
        id: tool._id,
        name: tool.name,
        category: tool.category,
        condition: tool.condition,
        description: tool.description,
        availability: availability(await activeLoans(ctx, tool._id), today),
      })),
    );
  },
});

export const create = authedMutation({
  args: details,
  handler: async (ctx, args) => {
    return await ctx.db.insert("tools", {
      ...cleanDetails(args),
      ownerId: ctx.user._id,
    });
  },
});

export const update = authedMutation({
  args: { toolId: v.id("tools"), ...details },
  handler: async (ctx, { toolId, ...input }) => {
    const tool = await requireListedTool(ctx, toolId);
    if (tool.ownerId !== ctx.user._id) throw appError("forbidden");
    await ctx.db.patch(toolId, cleanDetails(input));
  },
});

/** Archives a listing, keeping its loan history. */
export const remove = authedMutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const tool = await requireListedTool(ctx, toolId);
    const isAdmin = ctx.user.role === "admin";
    if (!isAdmin && tool.ownerId !== ctx.user._id) throw appError("forbidden");
    if (!isAdmin && (await activeLoans(ctx, toolId)).length > 0) {
      throw appError("tool_on_loan");
    }
    await declinePending(ctx, toolId);
    await ctx.db.patch(toolId, { archivedAt: Date.now() });
  },
});
