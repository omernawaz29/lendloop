"use client";

import { useConvexAuth, useQuery } from "convex/react";
import type { ReactNode } from "react";
import { api } from "../../convex/_generated/api";
import { EmptyState, Spinner } from "./ui/feedback";

/**
 * Holds back a page until Convex knows the user and has their profile. Queries
 * that require a user would fail if they ran any earlier.
 */
export function SignedInGate({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");

  if (isLoading) return <Spinner />;
  if (!isAuthenticated) {
    return <EmptyState>Sign in to see this page.</EmptyState>;
  }
  if (!me) return <Spinner label="Setting up your account" />;
  return children;
}
