import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Just after the UTC date changes.
crons.daily(
  "expire blocked loans",
  { hourUTC: 0, minuteUTC: 5 },
  internal.requests.expireBlocked,
);

export default crons;
