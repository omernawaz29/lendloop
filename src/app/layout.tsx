import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import { Header } from "@/components/header";
import { Nav } from "@/components/nav";
import { ConvexClientProvider } from "@/components/providers";
import { StoreUser } from "@/components/store-user";
import { ServerClock } from "@/lib/use-today";
import { connection } from "next/server";
import "./globals.css";

export const metadata: Metadata = {
  title: "LendLoop",
  description: "Borrow what you need. Lend what you don't.",
};

/** Read per request, so the time is never fixed when the app is built. */
async function requestTime() {
  await connection();
  return Date.now();
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const now = await requestTime();

  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <ClerkProvider dynamic afterSignOutUrl="/">
          <ConvexClientProvider>
            <ServerClock now={now}>
              <Header />
              <Nav />
              <StoreUser>{children}</StoreUser>
            </ServerClock>
          </ConvexClientProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}
