"use client";

import { useState, type ComponentProps } from "react";
import { useAction } from "@/lib/use-action";
import { Button } from "./ui/button";
import { ErrorText } from "./ui/feedback";
import { Modal } from "./ui/modal";

/** A button for a destructive action, which asks before doing it. */
export function ConfirmButton({
  label,
  question,
  onConfirm,
  variant = "danger",
}: {
  label: string;
  question: string;
  onConfirm: () => Promise<unknown>;
  variant?: ComponentProps<typeof Button>["variant"];
}) {
  const [open, setOpen] = useState(false);
  const { run, reset, pending, error } = useAction();

  return (
    <>
      <Button
        variant={variant}
        onClick={() => {
          reset();
          setOpen(true);
        }}
      >
        {label}
      </Button>
      {open && (
        <Modal title={label} onClose={() => setOpen(false)}>
          <p className="mb-4 text-sm">{question}</p>
          <ErrorText>{error}</ErrorText>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Keep as is
            </Button>
            <Button
              disabled={pending}
              onClick={async () => {
                if (await run(onConfirm)) setOpen(false);
              }}
            >
              Confirm
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
