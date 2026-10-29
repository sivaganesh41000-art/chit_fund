import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { getCustomerNameIndex } from "@/lib/services/customers";
import { NewCustomerForm } from "./new-customer-form";

export const metadata = { title: "New Customer" };

export default async function NewCustomerPage({ searchParams }: { searchParams: Promise<{ name?: string; phone?: string }> }) {
  const [me, { name, phone }] = await Promise.all([requireUser(), searchParams]);
  if (!can(me.role, "customers.manage")) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Owner only"
        description="Only the owner can add customers."
        action={
          <Link href="/search" className={buttonVariants({ variant: "glass" })}>
            Back
          </Link>
        }
      />
    );
  }
  return (
    <NewCustomerForm
      nameIndex={await getCustomerNameIndex()}
      prefill={{ name: name?.slice(0, 80), phone: phone?.replace(/\D/g, "").slice(0, 12) }}
    />
  );
}
