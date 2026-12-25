"use client";

import { useSyncExternalStore } from "react";
import { currentDate } from "../../convex/lib/dates";

function subscribe(onChange: () => void) {
  const timer = setInterval(onChange, 60_000);
  return () => clearInterval(timer);
}

/** Today's date in UTC, updating when the day changes. */
export function useToday() {
  return useSyncExternalStore(subscribe, currentDate, currentDate);
}
