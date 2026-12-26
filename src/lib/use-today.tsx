"use client";

import {
  createContext,
  useCallback,
  useContext,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

type Clock = { serverNow: number; offset: number };

const ServerTime = createContext<Clock | null>(null);

export function ServerClock({
  now,
  children,
}: {
  now: number;
  children: ReactNode;
}) {
  // Measured once, at page load: later mounts would compare a stale server
  // time with the current device time.
  const [clock] = useState<Clock>(() => ({
    serverNow: now,
    offset: now - Date.now(),
  }));
  return <ServerTime.Provider value={clock}>{children}</ServerTime.Provider>;
}

function useClock() {
  const clock = useContext(ServerTime);
  if (!clock) throw new Error("This hook needs a ServerClock");
  return clock;
}

function subscribe(onChange: () => void) {
  const timer = setInterval(onChange, 60_000);
  return () => clearInterval(timer);
}

const dateOf = (time: number) => new Date(time).toISOString().slice(0, 10);

/** The server's time, to the minute. */
export function useNow() {
  const { serverNow, offset } = useClock();
  const minute = (time: number) => Math.floor(time / 60_000) * 60_000;
  const read = useCallback(() => minute(Date.now() + offset), [offset]);
  return useSyncExternalStore(subscribe, read, () => minute(serverNow));
}

/**
 * Today's date in UTC by the server's clock, updating when the day changes. A
 * device with the wrong date would otherwise be refused or shown wrong labels.
 */
export function useToday() {
  const { serverNow, offset } = useClock();
  const read = useCallback(() => dateOf(Date.now() + offset), [offset]);
  return useSyncExternalStore(subscribe, read, () => dateOf(serverNow));
}
