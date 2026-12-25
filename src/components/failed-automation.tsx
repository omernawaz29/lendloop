"use client";

import { useMutation, useQuery } from "convex/react";
import { subjectOf, timeAgo } from "@/lib/activity";
import { useAction } from "@/lib/use-action";
import { useNow } from "@/lib/use-today";
import { api } from "../../convex/_generated/api";
import { Button } from "./ui/button";
import { EmptyState, ErrorText, Spinner } from "./ui/feedback";

const ROW = "flex flex-wrap items-center justify-between gap-2 px-4 py-3";
const LIST = "divide-y divide-neutral-200 rounded-lg border border-neutral-200";

export function FailedAutomation() {
  const failures = useQuery(api.automation.failures);
  const retry = useMutation(api.automation.retry);
  const { run, pending, error } = useAction();
  const now = useNow();

  if (!failures) return <Spinner />;
  const { events, errors } = failures;
  if (events.length === 0 && errors.length === 0) {
    return <EmptyState>Nothing has failed.</EmptyState>;
  }

  return (
    <div className="space-y-4">
      <ErrorText>{error}</ErrorText>
      {events.length > 0 && (
        <ul aria-label="Emails not sent" className={LIST}>
          {events.map((event) => (
            <li key={event.id} className={ROW}>
              <span className="text-sm">
                <span className="font-medium">{subjectOf(event)}</span> to{" "}
                {event.recipientName} about {event.toolName},{" "}
                {timeAgo(event.createdAt, now)}
                {event.lastError && (
                  <span className="block text-neutral-600">
                    {event.lastError}
                  </span>
                )}
              </span>
              {event.kind === "request_notification" ? (
                <Button
                  variant="secondary"
                  disabled={pending}
                  onClick={() => run(() => retry({ eventId: event.id }))}
                >
                  Send again
                </Button>
              ) : (
                <span className="text-sm text-neutral-600">
                  Retried by the next daily run
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {errors.length > 0 && (
        <ul aria-label="Failed workflow runs" className={LIST}>
          {errors.map((failure) => (
            <li key={failure.id} className="px-4 py-3 text-sm">
              <span className="font-medium">{failure.workflow}</span>, step{" "}
              {failure.node}, {timeAgo(failure.createdAt, now)}
              <span className="block text-neutral-600">{failure.message}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
