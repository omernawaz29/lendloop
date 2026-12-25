"use client";

import { Show, SignInButton } from "@clerk/nextjs";
import { usePaginatedQuery } from "convex/react";
import Link from "next/link";
import { CATEGORY_LABELS } from "@/lib/labels";
import { useToday } from "@/lib/use-today";
import { api } from "../../../convex/_generated/api";
import { PAGE_SIZE, PagedList } from "../paged-list";
import { Button } from "../ui/button";
import { Badge } from "../ui/feedback";

export function PublicView() {
  const today = useToday();
  const { results, status, loadMore } = usePaginatedQuery(
    api.tools.listPublic,
    { today },
    { initialNumItems: PAGE_SIZE },
  );

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-semibold">LendLoop</h1>
      <p className="mt-2 text-neutral-600">
        Borrow what you need. Lend what you don&apos;t.
      </p>
      <div className="mt-6">
        <Show when="signed-out">
          <SignInButton mode="modal">
            <Button>Sign in to lend or borrow</Button>
          </SignInButton>
        </Show>
        <Show when="signed-in">
          <Link href="/tools" className="text-sm font-medium underline">
            Browse, lend and borrow
          </Link>
        </Show>
      </div>

      <h2 className="mt-10 mb-3 text-lg font-semibold">Available tools</h2>
      <PagedList
        items={results}
        status={status}
        loadMore={loadMore}
        empty="No tools are available right now."
        className="divide-y divide-neutral-200 rounded-lg border border-neutral-200"
      >
        {(tool, index) => (
          // The public list carries no identifiers, only name and category.
          <li
            key={index}
            className="flex items-center justify-between gap-3 px-4 py-3"
          >
            <span>{tool.name}</span>
            <Badge>{CATEGORY_LABELS[tool.category]}</Badge>
          </li>
        )}
      </PagedList>
    </main>
  );
}
