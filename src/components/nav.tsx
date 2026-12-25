"use client";

import { useConvexAuth, useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "../../convex/_generated/api";

const LINKS = [
  { href: "/tools", label: "Tools" },
  { href: "/listings", label: "My listings" },
  { href: "/requests", label: "My requests" },
  { href: "/incoming", label: "Incoming requests" },
];

export function Nav() {
  const pathname = usePathname();
  const { isAuthenticated } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  if (!isAuthenticated) return null;

  const links =
    me?.role === "admin"
      ? [...LINKS, { href: "/admin", label: "Admin" }]
      : LINKS;

  return (
    <nav aria-label="Main" className="border-b border-neutral-200">
      <ul className="mx-auto flex max-w-5xl flex-wrap gap-x-1 px-2">
        {links.map(({ href, label }) => {
          const active = pathname === href;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`block whitespace-nowrap border-b-2 px-3 py-2 text-sm ${
                  active
                    ? "border-neutral-900 font-medium"
                    : "border-transparent text-neutral-600 hover:text-neutral-900"
                }`}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
