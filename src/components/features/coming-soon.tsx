import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

/** Placeholder for screens that later build steps fill in. */
export function ComingSoon({ icon, title, step }: { icon: LucideIcon; title: string; step: number }) {
  return (
    <EmptyState
      icon={icon}
      title={title}
      description={`This screen is built in step ${step} of the delivery plan.`}
      action={
        <Link href="/" className={buttonVariants({ variant: "glass" })}>
          Back to dashboard
        </Link>
      }
    />
  );
}
