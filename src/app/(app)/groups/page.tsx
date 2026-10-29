import { ToastOnMount } from "@/components/ui/toast-on-mount";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { getGroupList } from "@/lib/services/groups";
import { GroupsBrowser } from "./groups-browser";

export const metadata = { title: "Groups" };

export default async function GroupsPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const [{ deleted }, me, groups] = await Promise.all([searchParams, requireUser(), getGroupList()]);
  return (
    <>
      {deleted === "1" && <ToastOnMount message="Group deleted" />}
      <GroupsBrowser groups={groups} canCreate={can(me.role, "groups.manage")} />
    </>
  );
}
