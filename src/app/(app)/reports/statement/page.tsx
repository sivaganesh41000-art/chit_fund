import { FileUser, UserRound } from "lucide-react";
import Link from "next/link";
import { ReportShell } from "@/components/reports/report-shell";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { getCustomerStatement } from "@/lib/services/reports";
import { searchCustomers } from "@/lib/services/search";
import { cn } from "@/lib/utils";
import { reportsGate } from "../owner-only";
import { StatementPicker } from "./statement-picker";

export const metadata = { title: "Customer statement" };

export default async function StatementPage({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const gate = await reportsGate();
  if (gate) return gate;
  const { customer } = await searchParams;

  if (!customer) return <StatementPicker initial={await searchCustomers({})} />;

  const statement = await getCustomerStatement(customer);
  if (!statement) {
    return (
      <EmptyState
        icon={FileUser}
        title="Customer not found"
        description="They may have been deleted."
        action={
          <Link href="/reports/statement" className={buttonVariants({ variant: "glass" })}>
            Pick another customer
          </Link>
        }
      />
    );
  }

  return (
    <ReportShell
      doc={statement.doc}
      icon={FileUser}
      tint="from-teal-500 via-emerald-500 to-lime-500 shadow-emerald-500/30"
      filters={
        <div className="flex gap-2">
          <Link href={`/customers/${statement.customer.id}`} className={cn(buttonVariants({ variant: "glass", size: "sm" }), "flex-1")}>
            <UserRound className="h-4 w-4" /> Open profile
          </Link>
          <Link href="/reports/statement" className={cn(buttonVariants({ variant: "glass", size: "sm" }), "flex-1")}>
            Another customer
          </Link>
        </div>
      }
    />
  );
}
