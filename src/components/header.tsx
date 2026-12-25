import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import Link from "next/link";

export function Header() {
  return (
    <header className="flex items-center justify-between border-b border-neutral-200 px-4 py-3">
      <Link href="/" className="font-semibold">
        LendLoop
      </Link>
      <Show when="signed-out">
        <SignInButton mode="modal">
          <button className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm text-white hover:bg-neutral-700">
            Sign in to lend or borrow
          </button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <UserButton />
      </Show>
    </header>
  );
}
