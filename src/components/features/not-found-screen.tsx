import { FileSearch, Home, Search } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * "We couldn't find that": a link to a group, customer or receipt that was deleted, or a
 * mistyped address. (No internet is a different screen: public/offline.html.)
 */
export function NotFoundScreen({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-col items-center px-6 py-16 text-center", className)}>
      <div className="grid h-20 w-20 place-items-center rounded-full bg-overdue-bg text-overdue">
        <FileSearch className="h-9 w-9" strokeWidth={1.75} />
      </div>
      <h1 className="mt-5 text-lg font-bold tracking-tight">We couldn&apos;t find that</h1>
      <p className="mt-1.5 max-w-xs text-sm text-muted">
        The group, customer or receipt may have been deleted, or the link is wrong.
      </p>
      <div className="mt-6 grid w-full max-w-xs gap-2">
        <Link href="/" className={buttonVariants({ size: "lg" })}>
          <Home className="h-5 w-5" /> Go to dashboard
        </Link>
        <Link href="/search" className={buttonVariants({ variant: "glass", size: "lg" })}>
          <Search className="h-5 w-5" /> Search customers
        </Link>
      </div>
    </div>
  );
}
