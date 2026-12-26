"use client";

import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { formatRange } from "@/lib/dates";
import { CATEGORY_LABELS } from "@/lib/labels";
import { useAction } from "@/lib/use-action";
import { useToday } from "@/lib/use-today";
import { api } from "../../../convex/_generated/api";
import { ActivityList } from "../activity-list";
import { ConfirmButton } from "../confirm-button";
import { FailedAutomation } from "../failed-automation";
import { PAGE_SIZE, PagedList } from "../paged-list";
import { StatusBadges } from "../request-card";
import { Button } from "../ui/button";
import { Badge, EmptyState, ErrorText, Spinner } from "../ui/feedback";

const ROW = "flex flex-wrap items-center justify-between gap-2 px-4 py-3";
const LIST = "divide-y divide-neutral-200 rounded-lg border border-neutral-200";

function Loans() {
  const today = useToday();
  const loans = useQuery(api.admin.listLoans, { today });
  return (
    <PagedList items={loans} empty="There are no loans yet." className={LIST}>
      {(loan) => (
        <li key={loan.id} className={ROW}>
          <span className="text-sm">
            <span className="font-medium">{loan.toolName}</span>,{" "}
            {loan.ownerName} to {loan.borrowerName},{" "}
            {formatRange(loan.startDate, loan.endDate)}
          </span>
          <StatusBadges request={loan} />
          <div className="w-full">
            <ActivityList items={loan.activity} />
          </div>
        </li>
      )}
    </PagedList>
  );
}

function Listings() {
  const today = useToday();
  const { results, status, loadMore } = usePaginatedQuery(
    api.tools.list,
    { today },
    { initialNumItems: PAGE_SIZE },
  );
  const remove = useMutation(api.tools.remove);
  return (
    <PagedList
      items={results}
      status={status}
      loadMore={loadMore}
      empty="There are no listings."
      className={LIST}
    >
      {(tool) => (
        <li key={tool.id} className={ROW}>
          <span className="text-sm">
            <span className="font-medium">{tool.name}</span>,{" "}
            {CATEGORY_LABELS[tool.category]}, listed by {tool.ownerName}
          </span>
          <ConfirmButton
            label="Remove"
            question={`Remove ${tool.name}, listed by ${tool.ownerName}? Loans not yet handed over will be cancelled.`}
            onConfirm={() => remove({ toolId: tool.id })}
          />
        </li>
      )}
    </PagedList>
  );
}

function Users() {
  const { results, status, loadMore } = usePaginatedQuery(
    api.admin.listUsers,
    {},
    { initialNumItems: PAGE_SIZE },
  );
  const setTrusted = useMutation(api.admin.setTrustedLender);
  const { run, pending, error } = useAction();
  return (
    <>
      <ErrorText>{error}</ErrorText>
      <PagedList
        items={results}
        status={status}
        loadMore={loadMore}
        empty="There are no users."
        className={LIST}
      >
        {(user) => (
          <li key={user.id} className={ROW}>
            <span className="flex items-center gap-2 text-sm">
              <span className="font-medium">{user.name}</span>
              {user.role === "admin" && <Badge>Admin</Badge>}
              {user.trustedLender && <Badge tone="blue">Trusted Lender</Badge>}
            </span>
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() =>
                run(() =>
                  setTrusted({
                    userId: user.id,
                    trusted: !user.trustedLender,
                  }),
                )
              }
            >
              {user.trustedLender
                ? "Remove Trusted Lender"
                : "Mark as Trusted Lender"}
            </Button>
          </li>
        )}
      </PagedList>
    </>
  );
}

export function AdminView() {
  const me = useQuery(api.users.me);
  if (!me) return <Spinner />;
  // Convenience only: every admin function checks the role itself.
  if (me.role !== "admin") {
    return <EmptyState>This page is for administrators.</EmptyState>;
  }
  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold">Admin</h1>
      {[
        ["Failed automation", <FailedAutomation key="failed" />],
        ["Loans", <Loans key="loans" />],
        ["Listings", <Listings key="listings" />],
        ["Users", <Users key="users" />],
      ].map(([title, content]) => (
        <section key={title as string}>
          <h2 className="mb-3 text-lg font-semibold">{title}</h2>
          {content}
        </section>
      ))}
    </div>
  );
}
