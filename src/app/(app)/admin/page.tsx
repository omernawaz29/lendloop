import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { AdminView } from "@/components/views/admin-view";

export const metadata: Metadata = { title: "Admin | LendLoop" };

export default async function Page() {
  await auth.protect();
  return <AdminView />;
}
