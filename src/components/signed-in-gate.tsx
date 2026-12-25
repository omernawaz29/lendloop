"use client";

import { useConvexAuth, useQuery } from "convex/react";
import type { ReactNode } from "react";
import { api } from "../../convex/_generated/api";
import { useProfileProblem } from "./store-user";
import { EmptyState, Spinner } from "./ui/feedback";

/**
 * Holds back a page until Convex knows the user and has their profile. Queries
 * that require a user would fail if they ran any earlier.
 */
export function SignedInGate({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");

  const problem = useProfileProblem();

  if (isLoading) return <Spinner />;
  if (!isAuthenticated) {
    return <EmptyState>Sign in to see this page.</EmptyState>;
  }
  if (!me) {
    // The reason is shown by `StoreUser`; do not load forever beneath it.
    if (problem) return null;
    return <Spinner label="Setting up your account" />;
  }
  return children;
}
