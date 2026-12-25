"use client";

import { describeActivity, type ActivityItem } from "@/lib/activity";
import { useNow } from "@/lib/use-today";

export function ActivityList({
  items,
}: {
  items: (ActivityItem & { id: string })[];
}) {
  const now = useNow();
  if (items.length === 0) return null;
  return (
    <ul
      aria-label="Recent activity"
      className="mt-2 space-y-0.5 text-xs text-neutral-600"
    >
      {items.map((item) => (
        <li key={item.id}>{describeActivity(item, now)}</li>
      ))}
    </ul>
  );
}
