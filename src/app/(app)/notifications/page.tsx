import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { listGroups, listNotifications } from "@/lib/db";
import { NotificationsScreen } from "./notifications-screen";

export const metadata = { title: "Notifications" };

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ group?: string }> }) {
  const [{ group }, me, entries, groups] = await Promise.all([searchParams, requireUser(), listNotifications({ limit: 100 }), listGroups()]);
  return (
    <NotificationsScreen
      entries={entries}
      groupNames={Object.fromEntries(groups.map((g) => [g.id, g.name]))}
      canConfigure={can(me.role, "settings.manage")}
      initialGroup={group}
    />
  );
}
