"use client";

import { useState } from "react";
import { errorMessage } from "./errors";

/** Tracks one user action: whether it is running, and why it failed. */
export function useAction() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setPending(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (caught) {
      setError(errorMessage(caught));
      return false;
    } finally {
      setPending(false);
    }
  }

  const reset = () => setError(null);

  return { run, reset, pending, error };
}
