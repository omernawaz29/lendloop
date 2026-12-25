"use client";

import { useState, type FormEvent } from "react";
import { addDays } from "@/lib/dates";
import { useAction } from "@/lib/use-action";
import { MAX_ADVANCE_DAYS, MAX_LOAN_DAYS } from "../../convex/lib/dates";
import { Button } from "./ui/button";
import { ErrorText } from "./ui/feedback";
import { Input } from "./ui/field";

export function RequestForm({
  today,
  onSubmit,
  onDone,
}: {
  today: string;
  onSubmit: (range: { startDate: string; endDate: string }) => Promise<unknown>;
  onDone: () => void;
}) {
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const { run, pending, error } = useAction();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await run(() => onSubmit({ startDate, endDate }))) onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <Input
        label="From"
        type="date"
        required
        min={today}
        max={addDays(today, MAX_ADVANCE_DAYS)}
        value={startDate}
        onChange={(e) => {
          const start = e.target.value;
          setStartDate(start);
          if (start > endDate) setEndDate(start);
        }}
      />
      <Input
        label="Until"
        type="date"
        required
        min={startDate}
        max={startDate ? addDays(startDate, MAX_LOAN_DAYS - 1) : undefined}
        value={endDate}
        onChange={(e) => setEndDate(e.target.value)}
      />
      <ErrorText>{error}</ErrorText>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          Send request
        </Button>
      </div>
    </form>
  );
}
