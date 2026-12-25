"use client";

import { useConvexAuth, useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useEffect, useState } from "react";
import { api } from "../../convex/_generated/api";

function describe(error: unknown) {
  if (
    error instanceof ConvexError &&
    error.data?.code === "profile_incomplete"
  ) {
    return "Your account is missing an email address in its sign-in token, so your profile could not be saved.";
  }
  return "Your profile could not be saved. Reload the page to try again.";
}

/** Saves the signed-in user's profile, and reports when that fails. */
export function StoreUser() {
  const { isAuthenticated } = useConvexAuth();
  const store = useMutation(api.users.store);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated) return;
    // A result that arrives after sign-out belongs to the previous session.
    let stale = false;
    store().then(
      () => {
        if (!stale) setProblem(null);
      },
      (error) => {
        if (!stale) setProblem(describe(error));
      },
    );
    return () => {
      stale = true;
    };
  }, [isAuthenticated, store]);

  if (!isAuthenticated || !problem) return null;
  return (
    <p role="alert" className="bg-red-50 px-4 py-2 text-sm text-red-800">
      {problem}
    </p>
  );
}
