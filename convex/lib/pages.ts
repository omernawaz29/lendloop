import type { PaginationOptions } from "convex/server";

export const MAX_PAGE_SIZE = 50;

/** Passes on only the size and cursor, so a caller cannot widen the read. */
export function boundedPage({ numItems, cursor }: PaginationOptions) {
  return { numItems: Math.min(numItems, MAX_PAGE_SIZE), cursor };
}
