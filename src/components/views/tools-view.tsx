"use client";

import { useMutation, usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  AVAILABILITY_LABELS,
  CATEGORY_LABELS,
  CONDITION_LABELS,
} from "@/lib/labels";
import { useToday } from "@/lib/use-today";
import { api } from "../../../convex/_generated/api";
import type { Category } from "../../../convex/lib/validators";
import { PAGE_SIZE, PagedList } from "../paged-list";
import { RequestForm } from "../request-form";
import { Button } from "../ui/button";
import { Badge, type Tone } from "../ui/feedback";
import { Select } from "../ui/field";
import { Modal } from "../ui/modal";

type Tool = FunctionReturnType<typeof api.tools.list>["page"][number];

const TONES: Record<Tool["availability"], Tone> = {
  available: "green",
  reserved: "amber",
  on_loan: "neutral",
};

const FILTER_OPTIONS = { "": "All categories", ...CATEGORY_LABELS };

export function ToolsView() {
  const today = useToday();
  const router = useRouter();
  const pathname = usePathname();
  // Kept in the URL so that a filtered view can be shared and reloaded.
  const param = useSearchParams().get("category") ?? "";
  // `in` would also accept inherited keys such as "toString".
  const category = Object.hasOwn(CATEGORY_LABELS, param)
    ? (param as Category)
    : undefined;

  const { results, status, loadMore } = usePaginatedQuery(
    api.tools.list,
    { today, category },
    { initialNumItems: PAGE_SIZE },
  );
  const createRequest = useMutation(api.requests.create);
  const [borrowing, setBorrowing] = useState<Tool | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold">Tools</h1>
        <div className="w-48">
          <Select
            label="Category"
            options={FILTER_OPTIONS}
            value={category ?? ""}
            onChange={(e) => {
              const next = e.target.value;
              router.replace(next ? `${pathname}?category=${next}` : pathname);
            }}
          />
        </div>
      </div>

      <p role="status" className="mb-3 text-sm text-green-800 empty:hidden">
        {sent && `Request for ${sent} sent. Follow it under My requests.`}
      </p>

      <PagedList
        items={results}
        status={status}
        loadMore={loadMore}
        empty="No tools listed here yet."
        className="grid gap-3 sm:grid-cols-2"
      >
        {(tool) => (
          <li
            key={tool.id}
            className="flex flex-col rounded-lg border border-neutral-200 p-4"
          >
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-medium">{tool.name}</h2>
              <Badge tone={TONES[tool.availability]}>
                {AVAILABILITY_LABELS[tool.availability]}
              </Badge>
            </div>
            <p className="text-sm text-neutral-600">
              {CATEGORY_LABELS[tool.category]} ·{" "}
              {CONDITION_LABELS[tool.condition]} condition
            </p>
            <p className="my-2 text-sm">{tool.description}</p>
            <div className="mt-auto flex items-center justify-between gap-2">
              <span className="text-sm text-neutral-600">
                {tool.isMine ? "Your listing" : tool.ownerName}{" "}
                {tool.ownerTrusted && <Badge tone="blue">Trusted Lender</Badge>}
              </span>
              {!tool.isMine && (
                <Button
                  onClick={() => {
                    setSent(null);
                    setBorrowing(tool);
                  }}
                >
                  Request to borrow
                </Button>
              )}
            </div>
          </li>
        )}
      </PagedList>

      {borrowing && (
        <Modal
          title={`Borrow ${borrowing.name}`}
          onClose={() => setBorrowing(null)}
        >
          <RequestForm
            today={today}
            onSubmit={async (range) => {
              await createRequest({ toolId: borrowing.id, ...range });
              setSent(borrowing.name);
            }}
            onDone={() => setBorrowing(null)}
          />
        </Modal>
      )}
    </>
  );
}
