import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { ListingsView } from "@/components/views/listings-view";

export const metadata: Metadata = { title: "My listings | LendLoop" };

export default async function Page() {
  await auth.protect();
  return <ListingsView />;
}
