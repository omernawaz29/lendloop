"use client";

import { useConvexAuth, useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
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

const ProfileProblem = createContext<string | null>(null);

/** Why the signed-in user's profile could not be saved, if it could not. */
export const useProfileProblem = () => useContext(ProfileProblem);

/** Saves the signed-in user's profile, and reports when that fails. */
export function StoreUser({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useConvexAuth();
  const store = useMutation(api.users.store);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated) return;
    // A result that arrives after sign-out belongs to the previous session.
    let stale = false;
    store().then(
      () => {
        if (!stale) setFailure(null);
      },
      (error) => {
        if (!stale) setFailure(describe(error));
      },
    );
    return () => {
      stale = true;
    };
  }, [isAuthenticated, store]);

  const problem = isAuthenticated ? failure : null;

  return (
    <ProfileProblem.Provider value={problem}>
      {problem && (
        <p role="alert" className="bg-red-50 px-4 py-2 text-sm text-red-800">
          {problem}
        </p>
      )}
      {children}
    </ProfileProblem.Provider>
  );
}
