import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { listUsers } from "@/lib/db";
import { AddUserSheet, EditUserSheet, type UserRow } from "./user-sheets";

export const metadata = { title: "Users" };

export default async function UsersPage() {
  const me = await requireUser();
  if (!can(me.role, "users.manage")) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Owner only"
        description="Only the owner can add users or change their access."
        action={
          <Link href="/more" className={buttonVariants({ variant: "glass" })}>
            Back
          </Link>
        }
      />
    );
  }

  const users: UserRow[] = (await listUsers())
    .map(({ id, name, email, role, active, notifyByEmail }) => ({ id, name, email, role, active, notifyByEmail }))
    .sort(
      (a, b) =>
        Number(b.active) - Number(a.active) ||
        Number(b.role === "Owner") - Number(a.role === "Owner") ||
        a.name.localeCompare(b.name),
    );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between px-1">
        <p className="text-sm text-muted">
          {users.filter((u) => u.active).length} active of {users.length}
        </p>
        <AddUserSheet />
      </div>
      <Card className="p-2">
        <ul className="divide-y divide-line">
          {users.map((user) => (
            <li key={user.id}>
              <EditUserSheet user={user} isSelf={user.id === me.id} />
            </li>
          ))}
        </ul>
      </Card>
      <p className="px-2 text-xs text-muted">
        Owners have full access. Collectors can view groups and customers, search, and record payments — they can&apos;t
        delete anything, change group settings or manage users.
      </p>
    </div>
  );
}
