"use client";

import { ArrowLeft, Bell, Plus, Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AppLogo } from "./app-logo";
import { ThemeToggle } from "./theme-toggle";

const titles: Record<string, string> = {
  "/groups": "Groups",
  "/groups/new": "New Group",
  "/search": "Search",
  "/payments": "Payments",
  "/notifications": "Notifications",
  "/more": "More",
  "/more/users": "Users",
  "/more/notifications": "Notifications & email",
  "/customers/new": "New Customer",
  "/auctions": "Enter Auction",
  "/reports": "Reports",
  "/reports/collection": "Collection report",
  "/reports/defaulters": "Defaulters",
  "/reports/statement": "Customer statement",
  "/reports/monthly": "Monthly summary",
  "/reports/auctions": "Auction history",
};

const iconButton = cn(buttonVariants({ variant: "ghost", size: "icon" }), "h-10 w-10 shrink-0");

function titleFor(pathname: string) {
  if (titles[pathname]) return titles[pathname];
  if (pathname.startsWith("/groups/")) return "Group";
  if (pathname.startsWith("/customers/")) return "Customer";
  if (pathname.startsWith("/receipts/")) return "Receipt";
  return "ChitFund Pro";
}

/** Where "back" goes when there is no in-app history ("/groups/abc" → "/groups"). */
function parentOf(pathname: string) {
  if (pathname.startsWith("/customers/")) return "/search";
  if (pathname.startsWith("/receipts/")) return "/payments";
  if (pathname === "/auctions") return "/groups";
  if (pathname === "/reports") return "/more";
  const parts = pathname.split("/").filter(Boolean);
  return parts.length >= 2 ? `/${parts.slice(0, -1).join("/")}` : null;
}

export function TopBar({ unreadCount, canCreateGroup }: { unreadCount: number; canCreateGroup: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const isHome = pathname === "/";
  const parent = parentOf(pathname);

  // Return to wherever the user came from (a group, the dashboard…); fall back to the parent screen.
  const goBack = () => (window.history.length > 1 ? router.back() : router.push(parent ?? "/"));

  return (
    <header className="sticky top-0 z-40 pt-safe print:hidden">
      <div className={cn("glass-strong mx-3 mt-2 flex h-14 items-center gap-0.5 rounded-2xl pr-1.5 shadow-soft", parent ? "pl-1" : "pl-3")}>
        {parent && (
          <button type="button" onClick={goBack} aria-label="Back" className={iconButton}>
            <ArrowLeft className="h-5 w-5" />
          </button>
        )}
        {isHome ? (
          <Link href="/" className="mr-auto flex min-w-0 items-center gap-2.5">
            <AppLogo className="h-8 w-8 shrink-0" />
            <span className="truncate text-[17px] font-extrabold tracking-tight">
              Chit<span className="text-brand">Fund</span> Pro
            </span>
          </Link>
        ) : (
          <h1 className="mr-auto min-w-0 truncate text-[17px] font-bold tracking-tight">{titleFor(pathname)}</h1>
        )}

        {canCreateGroup && pathname !== "/groups/new" && (
          <Link
            href="/groups/new"
            aria-label="Create new group"
            title="New group"
            className="mr-1 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand text-white shadow-md shadow-violet-500/30 transition active:scale-95 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
          >
            <Plus className="h-5 w-5" strokeWidth={2.5} />
          </Link>
        )}
        <Link href="/search" aria-label="Search customers" className={iconButton}>
          <Search className="h-5 w-5" />
        </Link>
        <Link
          href="/notifications"
          aria-label={`Notifications, ${unreadCount} unread`}
          className={cn(iconButton, "relative")}
        >
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <span className="absolute right-1 top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-overdue px-1 text-[10px] font-bold text-white ring-2 ring-bg">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </Link>
        <ThemeToggle className="h-10 w-10 shrink-0" />
      </div>
    </header>
  );
}
