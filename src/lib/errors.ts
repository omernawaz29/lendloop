import { ConvexError } from "convex/values";
import type { ErrorCode } from "../../convex/lib/errors";

const MESSAGES: Record<ErrorCode, string> = {
  unauthenticated: "Please sign in again.",
  forbidden: "You are not allowed to do that.",
  not_found: "That item is no longer available.",
  profile_incomplete: "Your account is missing an email address.",
  user_not_found: "That user was not found.",
  email_not_unique: "More than one user has that email address.",
  invalid_name: "Enter a name of up to 80 characters. Web addresses are removed or broken up.",
  invalid_description: "Enter a description of up to 500 characters.",
  invalid_dates:
    "Check the dates: start within 90 days, and borrow for up to 30.",
  invalid_status: "This request has changed. It can no longer be updated.",
  own_tool: "You cannot borrow your own tool.",
  duplicate_request: "You already asked for this tool on some of those days.",
  too_many_requests: "You already have 3 pending requests for this tool.",
  request_limit:
    "You have sent too many borrow requests. Try again in an hour.",
  listing_limit: "You have listed too many tools today. Try again tomorrow.",
  unavailable: "The tool is already lent on some of those days.",
  dates_passed: "The requested dates have passed.",
  tool_on_loan: "This tool has an approved loan, so it cannot be removed yet.",
};

export function errorMessage(error: unknown) {
  if (error instanceof ConvexError) {
    const code = (error.data as { code?: ErrorCode } | undefined)?.code;
    if (code && code in MESSAGES) return MESSAGES[code];
  }
  return "Something went wrong. Please try again.";
}
