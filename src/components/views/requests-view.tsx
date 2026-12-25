"use client";

import { useQuery } from "convex/react";
import { useToday } from "@/lib/use-today";
import { api } from "../../../convex/_generated/api";
import { PagedList } from "../paged-list";
import { RequestCard } from "../request-card";

const SIDES = {
  borrower: {
    title: "My requests",
    query: api.requests.listMine,
    empty: "You have not asked to borrow anything yet.",
  },
  owner: {
    title: "Incoming requests",
    query: api.requests.listIncoming,
    empty: "Nobody has asked to borrow your tools yet.",
  },
};

export function RequestsView({ side }: { side: keyof typeof SIDES }) {
  const today = useToday();
  const { title, query, empty } = SIDES[side];
  const requests = useQuery(query, { today });

  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">{title}</h1>
      <PagedList items={requests} empty={empty}>
        {(request) => (
          <RequestCard key={request.id} request={request} side={side} />
        )}
      </PagedList>
    </>
  );
}
