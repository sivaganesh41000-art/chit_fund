"use client";

import { motion } from "framer-motion";
import { Ellipsis, House, LayoutGrid, Search, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const items = [
  { href: "/", label: "Home", icon: House },
  { href: "/groups", label: "Groups", icon: LayoutGrid },
  { href: "/search", label: "Search", icon: Search },
  { href: "/payments", label: "Payments", icon: Wallet },
  { href: "/more", label: "More", icon: Ellipsis },
];

function isActive(pathname: string, href: string) {
  if (href === "/more" && pathname.startsWith("/reports")) return true;
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-md px-3 pb-safe print:hidden"
    >
      <ul className="glass-strong flex h-[68px] items-stretch justify-around rounded-[1.6rem] px-1 shadow-soft">
        {items.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                prefetch
                aria-current={active ? "page" : undefined}
                className="flex h-full flex-col items-center justify-center gap-1 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="relative grid h-8 w-14 place-items-center">
                  {active && (
                    <motion.span
                      layoutId="nav-pill"
                      className="absolute inset-0 rounded-full bg-brand shadow-md shadow-violet-500/40"
                      transition={{ type: "spring", stiffness: 500, damping: 38 }}
                    />
                  )}
                  <Icon
                    className={cn(
                      "relative h-[19px] w-[19px] transition-colors",
                      active ? "text-on-brand" : "text-muted",
                    )}
                    strokeWidth={active ? 2.4 : 2}
                  />
                </span>
                <span
                  className={cn(
                    "text-[11px] font-semibold transition-colors",
                    active ? "text-fg" : "text-muted",
                  )}
                >
                  {label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
