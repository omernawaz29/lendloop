"use client";

import { useState, type FormEvent } from "react";
import { CATEGORY_LABELS, CONDITION_LABELS } from "@/lib/labels";
import { useAction } from "@/lib/use-action";
import {
  DESCRIPTION_MAX,
  NAME_MAX,
  type Category,
  type Condition,
} from "../../convex/lib/validators";
import { Button } from "./ui/button";
import { ErrorText } from "./ui/feedback";
import { Input, Select, TextArea } from "./ui/field";

export type ToolDetails = {
  name: string;
  category: Category;
  condition: Condition;
  description: string;
};

export function ToolForm({
  initial,
  submitLabel,
  onSubmit,
  onDone,
}: {
  initial?: ToolDetails;
  submitLabel: string;
  onSubmit: (details: ToolDetails) => Promise<unknown>;
  onDone: () => void;
}) {
  const [details, setDetails] = useState<ToolDetails>(
    initial ?? {
      name: "",
      category: "power_tools",
      condition: "good",
      description: "",
    },
  );
  const [invalid, setInvalid] = useState<string | null>(null);
  const { run, pending, error } = useAction();
  const set = (change: Partial<ToolDetails>) =>
    setDetails((current) => ({ ...current, ...change }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    // `required` accepts blanks, which the server would reject.
    if (!details.name.trim() || !details.description.trim()) {
      setInvalid("Enter a name and a description.");
      return;
    }
    setInvalid(null);
    if (await run(() => onSubmit(details))) onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <Input
        label="Name"
        required
        maxLength={NAME_MAX}
        value={details.name}
        onChange={(e) => set({ name: e.target.value })}
      />
      <Select
        label="Category"
        options={CATEGORY_LABELS}
        value={details.category}
        onChange={(e) => set({ category: e.target.value as Category })}
      />
      <Select
        label="Condition"
        options={CONDITION_LABELS}
        value={details.condition}
        onChange={(e) => set({ condition: e.target.value as Condition })}
      />
      <TextArea
        label="Short description"
        required
        maxLength={DESCRIPTION_MAX}
        value={details.description}
        onChange={(e) => set({ description: e.target.value })}
      />
      <ErrorText>{invalid ?? error}</ErrorText>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
