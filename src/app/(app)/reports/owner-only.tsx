import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";

/** Reports are owner-only (reports.view). Returns the screen to show instead, or null. */
export async function reportsGate() {
  const me = await requireUser();
  if (can(me.role, "reports.view")) return null;
  return (
    <EmptyState
      icon={ShieldAlert}
      title="Owner only"
      description="Reports show the whole business's money, so only the owner can open them. You can still see dues on each group and customer."
      action={
        <Link href="/" className={buttonVariants({ variant: "glass" })}>
          Back to dashboard
        </Link>
      }
    />
  );
}
