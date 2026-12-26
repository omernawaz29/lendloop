import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Just after the UTC date changes.
crons.daily(
  "sweep blocked loans",
  { hourUTC: 0, minuteUTC: 5 },
  internal.requests.sweepBlocked,
);

crons.daily(
  "expire unanswered requests",
  { hourUTC: 0, minuteUTC: 10 },
  internal.requests.expirePending,
);

export default crons;
