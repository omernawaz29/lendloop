import type { PaginationOptions } from "convex/server";

export const MAX_PAGE_SIZE = 50;
/** Caps a page bounded by cursors; past this, Convex asks the client to split. */
export const MAX_ROWS_READ = 200;

/**
 * Keeps only what the reactive client needs, so a caller cannot widen the read.
 * `endCursor` must survive: it marks where a split page stops, and dropping it
 * would skip or repeat items.
 */
export function boundedPage({
  numItems,
  cursor,
  endCursor,
}: PaginationOptions) {
  return {
    numItems: Math.min(numItems, MAX_PAGE_SIZE),
    cursor,
    endCursor,
    maximumRowsRead: MAX_ROWS_READ,
  };
}
