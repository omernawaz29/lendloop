import { describe, expect, test } from "vitest";
import { describeActivity, timeAgo } from "./activity";

const NOW = Date.parse("2027-03-10T12:00:00Z");
const ago = (minutes: number) => NOW - minutes * 60_000;

describe("activity", () => {
  test.each([
    [0, "just now"],
    [5, "5 minutes ago"],
    [180, "3 hours ago"],
    [60 * 24, "yesterday"],
    [60 * 48, "2 days ago"],
  ])("describes %i minutes as %s", (minutes, text) => {
    expect(timeAgo(ago(minutes), NOW)).toBe(text);
  });

  test("states what was sent, to whom and whether it arrived", () => {
    const reminder = {
      kind: "overdue_reminder" as const,
      recipientName: "Ben",
      at: ago(60 * 48),
    };
    expect(describeActivity({ ...reminder, delivery: "sent" }, NOW)).toBe(
      "Reminder to Ben sent 2 days ago",
    );
    expect(describeActivity({ ...reminder, delivery: "failed" }, NOW)).toBe(
      "Reminder to Ben could not be sent",
    );
    expect(describeActivity({ ...reminder, delivery: "skipped" }, NOW)).toBe(
      "Reminder to Ben was not sent",
    );
    expect(
      describeActivity(
        {
          ...reminder,
          kind: "request_notification",
          notice: "approved",
          delivery: "claimed",
        },
        NOW,
      ),
    ).toBe("Approval email to Ben is waiting to be sent");
  });
});
