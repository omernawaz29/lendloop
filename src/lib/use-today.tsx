"use client";

import {
  createContext,
  useCallback,
  useContext,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

const ServerNow = createContext<number | null>(null);

export function ServerClock({
  now,
  children,
}: {
  now: number;
  children: ReactNode;
}) {
  return <ServerNow.Provider value={now}>{children}</ServerNow.Provider>;
}

function subscribe(onChange: () => void) {
  const timer = setInterval(onChange, 60_000);
  return () => clearInterval(timer);
}

const dateOf = (time: number) => new Date(time).toISOString().slice(0, 10);

/**
 * Today's date in UTC by the server's clock, updating when the day changes. A
 * device with the wrong date would otherwise be refused or shown wrong labels.
 */
export function useToday() {
  const serverNow = useContext(ServerNow);
  if (serverNow === null) throw new Error("useToday needs a ServerClock");
  const [offset] = useState(() => serverNow - Date.now());
  const read = useCallback(() => dateOf(Date.now() + offset), [offset]);
  return useSyncExternalStore(subscribe, read, () => dateOf(serverNow));
}
