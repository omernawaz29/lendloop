import { v, type Infer } from "convex/values";

export const NAME_MAX = 80;
export const DESCRIPTION_MAX = 500;

export const role = v.union(v.literal("user"), v.literal("admin"));

export const category = v.union(
  v.literal("power_tools"),
  v.literal("garden"),
  v.literal("kitchen"),
  v.literal("camping"),
  v.literal("cleaning"),
  v.literal("other"),
);

export const condition = v.union(
  v.literal("new"),
  v.literal("good"),
  v.literal("fair"),
  v.literal("worn"),
);

export const requestStatus = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
  // Approved, but never handed over because an earlier loan was still out.
  v.literal("unfulfilled"),
  // Pending until its dates passed, with no answer from the owner.
  v.literal("expired"),
);

/** What a notification announces: a new status, or a turn in a loan's course. */
export const notice = v.union(
  ...requestStatus.members,
  v.literal("blocked"),
  // A held-up tool is back and the loan can go ahead.
  v.literal("ready"),
  // Cancelled because an admin removed the listing.
  v.literal("removed"),
);

export const eventKind = v.union(
  v.literal("request_notification"),
  v.literal("overdue_reminder"),
);

export const delivery = v.union(
  v.literal("queued"),
  v.literal("claimed"),
  v.literal("sent"),
  // No longer worth sending: outdated, or replaced by a later reminder.
  v.literal("skipped"),
  v.literal("failed"),
);

export type Role = Infer<typeof role>;
export type Notice = Infer<typeof notice>;
export type Category = Infer<typeof category>;
export type Condition = Infer<typeof condition>;
export type RequestStatus = Infer<typeof requestStatus>;
