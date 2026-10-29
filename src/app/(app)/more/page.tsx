import { BarChart3, BellRing, ChevronRight, LogOut, UsersRound } from "lucide-react";
import Link from "next/link";
import { RoleBadge } from "@/components/features/role-badge";
import { UserAvatar } from "@/components/features/user-avatar";
import { Card, SectionHeader } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";
import { can, ROLE_INFO } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { listUsers } from "@/lib/db";
import { DAILY_CHECK_TIME } from "@/lib/rules";
import { logoutAction } from "./actions";
import { ChangePasswordSheet } from "./change-password-sheet";
import { ProfileSheet } from "./profile-sheet";
import { RowIcon, RowText } from "./settings-row";
import { ThemePicker } from "./theme-picker";

export const metadata = { title: "More" };

export default async function MorePage() {
  const me = await requireUser();
  const manageUsers = can(me.role, "users.manage");
  const manageSettings = can(me.role, "settings.manage");
  const viewReports = can(me.role, "reports.view");
  const userCount = manageUsers ? (await listUsers()).filter((u) => u.active).length : 0;

  return (
    <div className="space-y-6">
      <Card className="relative overflow-hidden p-5">
        <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-brand opacity-20 blur-2xl" aria-hidden />
        <div className="relative flex items-center gap-4">
          <UserAvatar name={me.name} className="h-16 w-16 rounded-[1.25rem] text-xl" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-extrabold tracking-tight">{me.name}</p>
            <p className="truncate text-sm text-muted">{me.email}</p>
            <RoleBadge role={me.role} className="mt-2" />
          </div>
        </div>
        <p className="relative mt-4 rounded-2xl bg-fg/[0.04] px-3 py-2 text-xs text-muted">{ROLE_INFO[me.role].description}</p>
      </Card>

      {viewReports && (
        <Link
          href="/reports"
          className="glass flex items-center gap-3 rounded-3xl p-3 shadow-soft transition hover:bg-fg/[0.04] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <RowIcon icon={BarChart3} tint="from-indigo-500 via-violet-500 to-pink-500" />
          <RowText label="Reports" hint="Collections, defaulters, statements, monthly summary, auctions · Excel & PDF" />
          <ChevronRight className="h-5 w-5 text-muted" />
        </Link>
      )}

      <section>
        <SectionHeader title="Account" />
        <Card className="space-y-1 p-2">
          <ProfileSheet name={me.name} email={me.email} />
          <ChangePasswordSheet />
        </Card>
      </section>

      <section>
        <SectionHeader title="Appearance" />
        <Card className="p-2">
          <ThemePicker />
        </Card>
      </section>

      {(manageUsers || manageSettings) && (
        <section>
          <SectionHeader title="Manage" />
          <Card className="space-y-1 p-2">
            {manageSettings && (
              <Link
                href="/more/notifications"
                className="flex items-center gap-3 rounded-2xl px-2 py-2.5 transition hover:bg-fg/[0.04] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <RowIcon icon={BellRing} tint="from-rose-500 to-orange-500" />
                <RowText label="Notifications & email" hint={`Gmail · daily report at ${DAILY_CHECK_TIME} · customer reminders`} />
                <ChevronRight className="h-5 w-5 text-muted" />
              </Link>
            )}
            {manageUsers && (
              <Link
                href="/more/users"
                className="flex items-center gap-3 rounded-2xl px-2 py-2.5 transition hover:bg-fg/[0.04] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <RowIcon icon={UsersRound} tint="from-emerald-500 to-teal-500" />
                <RowText label="Users" hint={`${userCount} active · add, disable or reset passwords`} />
                <ChevronRight className="h-5 w-5 text-muted" />
              </Link>
            )}
          </Card>
        </section>
      )}

      <form action={logoutAction}>
        <SubmitButton variant="glass" size="lg" className="w-full text-overdue" pendingLabel="Signing out…">
          <LogOut className="h-5 w-5" /> Log out
        </SubmitButton>
      </form>

      <p className="text-center text-xs text-muted">ChitFund Pro · v1.0</p>
    </div>
  );
}
