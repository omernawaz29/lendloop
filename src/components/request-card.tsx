"use client";

import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { formatRange } from "@/lib/dates";
import { STATUS_LABELS } from "@/lib/labels";
import { useAction } from "@/lib/use-action";
import { api } from "../../convex/_generated/api";
import { ActivityList } from "./activity-list";
import { ConfirmButton } from "./confirm-button";
import { Button } from "./ui/button";
import { Badge, ErrorText, type Tone } from "./ui/feedback";

export type RequestItem = FunctionReturnType<
  typeof api.requests.listMine
>[number];

const STATUS_TONES: Record<RequestItem["status"], Tone> = {
  pending: "amber",
  approved: "blue",
  declined: "neutral",
  cancelled: "neutral",
  returned: "green",
  unfulfilled: "neutral",
  expired: "neutral",
};

export function StatusBadges({
  request,
}: {
  request: Pick<RequestItem, "status" | "overdue" | "blocked">;
}) {
  return (
    <span className="flex flex-wrap gap-1">
      <Badge tone={STATUS_TONES[request.status]}>
        {STATUS_LABELS[request.status]}
      </Badge>
      {request.overdue && <Badge tone="red">Overdue</Badge>}
      {request.blocked && <Badge tone="red">Held up</Badge>}
    </span>
  );
}

export function RequestCard({
  request,
  side,
}: {
  request: RequestItem;
  side: "borrower" | "owner";
}) {
  const approve = useMutation(api.requests.approve);
  const decline = useMutation(api.requests.decline);
  const cancel = useMutation(api.requests.cancel);
  const markReturned = useMutation(api.requests.markReturned);
  const { run, pending, error } = useAction();
  const requestId = request.id;

  return (
    <li className="rounded-lg border border-neutral-200 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-medium">{request.toolName}</h2>
          <p className="text-sm text-neutral-600">
            {side === "owner"
              ? `${request.borrowerName} wants to borrow`
              : `From ${request.ownerName}`}
          </p>
          <p className="text-sm">
            {formatRange(request.startDate, request.endDate)}
          </p>
        </div>
        <StatusBadges request={request} />
      </div>

      {request.blocked && (
        <p className="mt-2 text-sm text-neutral-700">
          An earlier loan of this tool has not been returned yet. Either of you
          can cancel.
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2 empty:hidden">
        {request.canApprove && (
          <Button
            disabled={pending}
            onClick={() => run(() => approve({ requestId }))}
          >
            Approve
          </Button>
        )}
        {request.canDecline && (
          <ConfirmButton
            variant="secondary"
            label="Decline"
            question={`Decline ${request.borrowerName}'s request for ${request.toolName}? This cannot be undone.`}
            onConfirm={() => decline({ requestId })}
          />
        )}
        {request.canMarkReturned && (
          <ConfirmButton
            variant="primary"
            label="Mark returned"
            question={`Do you have ${request.toolName} back?`}
            onConfirm={() => markReturned({ requestId })}
          />
        )}
        {request.canCancel && (
          <ConfirmButton
            label={request.status === "pending" ? "Withdraw" : "Cancel loan"}
            question={`Cancel this request for ${request.toolName}?`}
            onConfirm={() => cancel({ requestId })}
          />
        )}
      </div>
      <ErrorText>{error}</ErrorText>
      <ActivityList items={request.activity} />
    </li>
  );
}
