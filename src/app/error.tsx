"use client";

import { Button } from "@/components/ui/button";
import { ErrorText } from "@/components/ui/feedback";
import { errorMessage } from "@/lib/errors";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <div className="space-y-3 px-4 py-8 text-center">
      <ErrorText>{errorMessage(error)}</ErrorText>
      <Button variant="secondary" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
