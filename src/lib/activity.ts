import type { Notice } from "../../convex/lib/validators";

const SUBJECTS: Record<Notice, string> = {
  pending: "New request email",
  approved: "Approval email",
  declined: "Decline email",
  cancelled: "Cancellation email",
  returned: "Return email",
  blocked: "Held-up loan email",
  unfulfilled: "Missed loan email",
  expired: "Expired request email",
  ready: "Tool is back email",
  removed: "Listing removed email",
};

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

export function timeAgo(at: number, now: number) {
  const minutes = Math.max(0, Math.floor((now - at) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return relative.format(-minutes, "minute");
  if (minutes < 60 * 24) {
    return relative.format(-Math.floor(minutes / 60), "hour");
  }
  return relative.format(-Math.floor(minutes / (60 * 24)), "day");
}

export type ActivityItem = {
  kind: "request_notification" | "overdue_reminder";
  notice?: Notice;
  delivery: "queued" | "claimed" | "sent" | "failed" | "skipped";
  recipientName: string;
  at: number;
};

export function subjectOf(item: Pick<ActivityItem, "kind" | "notice">) {
  if (item.kind === "overdue_reminder") return "Reminder";
  return item.notice ? SUBJECTS[item.notice] : "Email";
}

/** One line of history, for example "Reminder to Ben sent 2 days ago". */
export function describeActivity(item: ActivityItem, now: number) {
  const what = `${subjectOf(item)} to ${item.recipientName}`;
  if (item.delivery === "sent") return `${what} sent ${timeAgo(item.at, now)}`;
  if (item.delivery === "failed") return `${what} could not be sent`;
  if (item.delivery === "skipped") return `${what} was not sent`;
  return `${what} is waiting to be sent`;
}
