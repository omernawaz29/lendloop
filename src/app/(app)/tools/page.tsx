import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { ToolsView } from "@/components/views/tools-view";

export const metadata: Metadata = { title: "Tools | LendLoop" };

export default async function Page() {
  await auth.protect();
  return <ToolsView />;
}
