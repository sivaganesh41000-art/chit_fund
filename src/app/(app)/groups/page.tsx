import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { getGroupList } from "@/lib/services/groups";
import { GroupsBrowser } from "./groups-browser";

export const metadata = { title: "Groups" };

export default async function GroupsPage() {
  const [me, groups] = await Promise.all([requireUser(), getGroupList()]);
  return <GroupsBrowser groups={groups} canCreate={can(me.role, "groups.manage")} />;
}
