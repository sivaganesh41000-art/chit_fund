import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { getNotificationOverview } from "@/lib/services/notifications";
import { NotificationSettingsScreen } from "./notification-settings";

export const metadata = { title: "Notifications & email" };

export default async function NotificationSettingsPage() {
  const me = await requireUser();
  if (!can(me.role, "settings.manage")) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Owner only"
        description="Only the owner can change email and reminder settings."
        action={
          <Link href="/more" className={buttonVariants({ variant: "glass" })}>
            Back
          </Link>
        }
      />
    );
  }
  return <NotificationSettingsScreen overview={await getNotificationOverview()} />;
}
