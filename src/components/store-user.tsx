"use client";

import { useConvexAuth, useMutation } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "../../convex/_generated/api";

/** Saves the signed-in user's profile, and reports when that fails. */
export function StoreUser() {
  const { isAuthenticated } = useConvexAuth();
  const store = useMutation(api.users.store);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) return;
    store().then(
      () => setFailed(false),
      () => setFailed(true),
    );
  }, [isAuthenticated, store]);

  if (!failed) return null;
  return (
    <p role="alert" className="bg-red-50 px-4 py-2 text-sm text-red-800">
      Your profile could not be saved. Reload the page to try again.
    </p>
  );
}
