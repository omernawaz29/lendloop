import { ConvexError } from "convex/values";

/** Stable codes that clients translate into messages. */
export type ErrorCode =
  | "unauthenticated"
  | "forbidden"
  | "not_found"
  | "profile_incomplete"
  | "user_not_found"
  | "email_not_unique"
  | "invalid_name"
  | "invalid_description"
  | "invalid_dates"
  | "invalid_status"
  | "own_tool"
  | "duplicate_request"
  | "too_many_requests"
  | "request_limit"
  | "listing_limit"
  | "unavailable"
  | "dates_passed"
  | "tool_on_loan";

export function appError(code: ErrorCode) {
  return new ConvexError({ code });
}
