import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import { Header } from "@/components/header";
import { Nav } from "@/components/nav";
import { ConvexClientProvider } from "@/components/providers";
import { StoreUser } from "@/components/store-user";
import "./globals.css";

export const metadata: Metadata = {
  title: "LendLoop",
  description: "Borrow what you need. Lend what you don't.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <ClerkProvider afterSignOutUrl="/">
          <ConvexClientProvider>
            <Header />
            <Nav />
            <StoreUser />
            {children}
          </ConvexClientProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}
