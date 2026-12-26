"use client";

import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import {
  AVAILABILITY_LABELS,
  CATEGORY_LABELS,
  CONDITION_LABELS,
} from "@/lib/labels";
import { useToday } from "@/lib/use-today";
import { api } from "../../../convex/_generated/api";
import { ConfirmButton } from "../confirm-button";
import { PAGE_SIZE, PagedList } from "../paged-list";
import { ToolForm } from "../tool-form";
import { Button } from "../ui/button";
import { Badge } from "../ui/feedback";
import { Modal } from "../ui/modal";

type Tool = FunctionReturnType<typeof api.tools.listMine>["page"][number];

export function ListingsView() {
  const today = useToday();
  const { results, status, loadMore } = usePaginatedQuery(
    api.tools.listMine,
    { today },
    { initialNumItems: PAGE_SIZE },
  );
  // An admin can remove a lent tool, which also cancels loans.
  const isAdmin = useQuery(api.users.me)?.role === "admin";
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const remove = useMutation(api.tools.remove);
  // "new" opens an empty form; a tool opens it for editing.
  const [editing, setEditing] = useState<Tool | "new" | null>(null);
  const close = () => setEditing(null);

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">My listings</h1>
        <Button onClick={() => setEditing("new")}>List a tool</Button>
      </div>

      <PagedList
        items={results}
        status={status}
        loadMore={loadMore}
        empty="You have not listed any tools yet."
      >
        {(tool) => (
          <li
            key={tool.id}
            className="rounded-lg border border-neutral-200 p-4"
          >
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-medium">{tool.name}</h2>
              <Badge>{AVAILABILITY_LABELS[tool.availability]}</Badge>
            </div>
            <p className="text-sm text-neutral-600">
              {CATEGORY_LABELS[tool.category]} ·{" "}
              {CONDITION_LABELS[tool.condition]} condition
            </p>
            <p className="my-2 text-sm">{tool.description}</p>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setEditing(tool)}>
                Edit
              </Button>
              <ConfirmButton
                label="Remove"
                question={`Remove ${tool.name}? Pending requests for it will be declined.${isAdmin ? " Loans not yet handed over will be cancelled." : ""}`}
                onConfirm={() => remove({ toolId: tool.id })}
              />
            </div>
          </li>
        )}
      </PagedList>

      {editing && (
        <Modal
          title={editing === "new" ? "List a tool" : "Edit listing"}
          onClose={close}
        >
          <ToolForm
            initial={
              editing === "new"
                ? undefined
                : {
                    name: editing.name,
                    category: editing.category,
                    condition: editing.condition,
                    description: editing.description,
                  }
            }
            submitLabel={editing === "new" ? "List tool" : "Save changes"}
            onSubmit={(details) =>
              editing === "new"
                ? create(details)
                : update({ toolId: editing.id, ...details })
            }
            onDone={close}
          />
        </Modal>
      )}
    </>
  );
}
