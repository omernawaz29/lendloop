import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  category,
  condition,
  delivery,
  eventKind,
  notice,
  requestStatus,
  role,
} from "./lib/validators";

export default defineSchema({
  users: defineTable({
    tokenIdentifier: v.string(),
    name: v.string(),
    email: v.string(),
    role,
    trustedLender: v.boolean(),
  })
    .index("by_token", ["tokenIdentifier"])
    .index("by_email", ["email"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category,
    condition,
    description: v.string(),
    archivedAt: v.optional(v.number()),
  })
    .index("by_owner", ["ownerId", "archivedAt"])
    // Every listing an owner ever made, newest last, for the daily limit.
    .index("by_creator", ["ownerId"])
    .index("by_archived_category", ["archivedAt", "category"]),

  borrowRequests: defineTable({
    toolId: v.id("tools"),
    ownerId: v.id("users"),
    borrowerId: v.id("users"),
    startDate: v.string(),
    endDate: v.string(),
    status: requestStatus,
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
    // Set when an earlier loan was returned only after this one had started.
    heldUpAt: v.optional(v.number()),
  })
    .index("by_tool_status", ["toolId", "status"])
    .index("by_borrower", ["borrowerId"])
    .index("by_borrower_status", ["borrowerId", "status"])
    .index("by_owner", ["ownerId"])
    .index("by_owner_status", ["ownerId", "status"])
    .index("by_status_end", ["status", "endDate"]),

  automationEvents: defineTable({
    key: v.string(),
    kind: eventKind,
    requestId: v.id("borrowRequests"),
    recipientId: v.id("users"),
    notice: v.optional(notice),
    reminderDate: v.optional(v.string()),
    delivery,
    attempts: v.number(),
    claimedAt: v.optional(v.number()),
    claimedBy: v.optional(v.string()),
    sentAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
  })
    .index("by_key", ["key"])
    .index("by_request", ["requestId"])
    .index("by_delivery", ["delivery"]),

  automationErrors: defineTable({
    executionId: v.string(),
    workflow: v.string(),
    node: v.string(),
    message: v.string(),
  }).index("by_execution", ["executionId"]),
});
