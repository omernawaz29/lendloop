import type { ReactNode } from "react";
import { SignedInGate } from "@/components/signed-in-gate";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <SignedInGate>{children}</SignedInGate>
    </main>
  );
}
