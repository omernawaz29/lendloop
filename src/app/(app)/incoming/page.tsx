import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { RequestsView } from "@/components/views/requests-view";

export const metadata: Metadata = { title: "Incoming requests | LendLoop" };

export default async function Page() {
  await auth.protect();
  return <RequestsView side="owner" />;
}
