import { paginationOptsValidator } from "convex/server";
import { v, type ObjectType } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { query, type MutationCtx } from "./_generated/server";
import { currentDate, requireDate, requireNearToday } from "./lib/dates";
import { appError } from "./lib/errors";
import { limitListings } from "./lib/limits";
import { authedMutation, authedQuery } from "./lib/functions";
import { activeLoans, availability } from "./lib/loans";
import { cancelForRemoval, declinePending } from "./lib/transitions";
import { boundedPage } from "./lib/pages";
import { MAX_TEXT_INPUT, plainText } from "./lib/text";
import {
  category,
  condition,
  DESCRIPTION_MAX,
  NAME_MAX,
} from "./lib/validators";

const details = {
  name: v.string(),
  category,
  condition,
  description: v.string(),
};

function cleanDetails(input: ObjectType<typeof details>) {
  // Refused before cleaning, so an enormous value costs nothing to reject.
  if (input.name.length > MAX_TEXT_INPUT) throw appError("invalid_name");
  const name = plainText(input.name);
  const description = input.description.trim();
  if (name.length < 1 || name.length > NAME_MAX) throw appError("invalid_name");
  if (description.length < 1 || description.length > DESCRIPTION_MAX) {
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
  args: { today: v.string(), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const today = requireNearToday(args.today);
    const result = await ctx.db
      .query("tools")
      .withIndex("by_archived_category", (q) => q.eq("archivedAt", undefined))
      .order("desc")
      .paginate(boundedPage(args.paginationOpts));

    // A page can come back short, because tools on loan are dropped from it.
    const listed = [];
    for (const tool of result.page) {
      const loans = await activeLoans(ctx, tool._id);
      if (availability(loans, today) !== "on_loan") {
        listed.push({ name: tool.name, category: tool.category });
      }
    }
    return { ...result, page: listed };
  },
});

export const list = authedQuery({
  args: {
    today: v.string(),
    category: v.optional(category),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    const today = requireDate(args.today);
    const wanted = args.category;
    const result = await ctx.db
      .query("tools")
      .withIndex("by_archived_category", (q) => {
        const listed = q.eq("archivedAt", undefined);
        return wanted ? listed.eq("category", wanted) : listed;
      })
      .order("desc")
      .paginate(boundedPage(args.paginationOpts));

    const page = await Promise.all(
      result.page.map(async (tool) => {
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
    return { ...result, page };
  },
});

export const listMine = authedQuery({
  args: { today: v.string(), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const today = requireDate(args.today);
    const result = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) =>
        q.eq("ownerId", ctx.user._id).eq("archivedAt", undefined),
      )
      .order("desc")
      .paginate(boundedPage(args.paginationOpts));

    const page = await Promise.all(
      result.page.map(async (tool) => ({
        id: tool._id,
        name: tool.name,
        category: tool.category,
        condition: tool.condition,
        description: tool.description,
        availability: availability(await activeLoans(ctx, tool._id), today),
      })),
    );
    return { ...result, page };
  },
});

export const create = authedMutation({
  args: details,
  handler: async (ctx, args) => {
    await limitListings(ctx, ctx.user._id);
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
    // Only an admin gets here with loans left: owners were refused above.
    if (isAdmin) await cancelForRemoval(ctx, toolId, currentDate());
    await ctx.db.patch(toolId, { archivedAt: Date.now() });
  },
});
