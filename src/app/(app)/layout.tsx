import { FlaskConical } from "lucide-react";
import { BottomNav } from "@/components/layout/bottom-nav";
import { Fab } from "@/components/layout/fab";
import { TopBar } from "@/components/layout/top-bar";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { countUnreadNotifications, databaseMode } from "@/lib/db";

// Every screen shows live data, so never pre-render at build time.
export const dynamic = "force-dynamic";

/** Signed-in app shell: floating top bar, scrolling content, bottom nav and "+" button. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const demo = databaseMode() === "demo";
  const [user, unread] = await Promise.all([requireUser(), countUnreadNotifications()]);

  return (
    <div className="mx-auto min-h-dvh w-full max-w-md md:max-w-3xl lg:max-w-5xl">
      <TopBar unreadCount={unread} canCreateGroup={can(user.role, "groups.manage")} />
      {demo && (
        <p className="mx-4 mt-3 flex items-center gap-2 rounded-2xl border border-partial/30 print:hidden bg-partial-bg px-3 py-2 text-xs font-semibold text-partial">
          <FlaskConical className="h-4 w-4 shrink-0" />
          Demo data — add your Airtable keys to .env.local to use real data.
        </p>
      )}
      <main className="px-4 pb-[calc(env(safe-area-inset-bottom)+170px)] pt-4">{children}</main>
      <Fab role={user.role} />
      <BottomNav />
    </div>
  );
}
