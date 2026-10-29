import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { todayISO } from "@/lib/dates";
import { getCustomerOptions } from "@/lib/services/groups";
import { CreateGroupWizard } from "./create-group-wizard";

export const metadata = { title: "New Group" };

export default async function NewGroupPage() {
  const me = await requireUser();
  if (!can(me.role, "groups.manage")) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Owner only"
        description="Only the owner can create new groups."
        action={
          <Link href="/groups" className={buttonVariants({ variant: "glass" })}>
            Back to groups
          </Link>
        }
      />
    );
  }
  const customers = await getCustomerOptions();
  return <CreateGroupWizard customers={customers} today={todayISO()} />;
}
