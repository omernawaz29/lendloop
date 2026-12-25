import type { ReactNode } from "react";
import { Button } from "./ui/button";
import { EmptyState, Spinner } from "./ui/feedback";

/** The status values of Convex's `usePaginatedQuery`. */
export type PageStatus =
  "LoadingFirstPage" | "CanLoadMore" | "LoadingMore" | "Exhausted";

export const PAGE_SIZE = 20;

/**
 * A list with its loading, empty and "load more" states, so no page can leave
 * one out. Lists that are not paginated pass only `items`.
 */
export function PagedList<T>({
  items,
  status = items === undefined ? "LoadingFirstPage" : "Exhausted",
  loadMore,
  empty,
  className = "space-y-3",
  children,
}: {
  items: T[] | undefined;
  status?: PageStatus;
  loadMore?: (count: number) => void;
  empty: string;
  className?: string;
  children: (item: T, index: number) => ReactNode;
}) {
  if (items === undefined || status === "LoadingFirstPage") return <Spinner />;
  // A page can be empty while later ones still hold items.
  const hasMore = status === "CanLoadMore" || status === "LoadingMore";

  return (
    <>
      {items.length === 0 && !hasMore ? (
        <EmptyState>{empty}</EmptyState>
      ) : (
        <ul className={className}>{items.map(children)}</ul>
      )}
      {hasMore && loadMore && (
        <div className="mt-4 text-center">
          <Button
            variant="secondary"
            disabled={status === "LoadingMore"}
            onClick={() => loadMore(PAGE_SIZE)}
          >
            {status === "LoadingMore" ? "Loading…" : "Load more"}
          </Button>
        </div>
      )}
    </>
  );
}
