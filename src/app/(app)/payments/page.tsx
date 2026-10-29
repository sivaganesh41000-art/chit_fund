import { ToastOnMount } from "@/components/ui/toast-on-mount";
import { requireUser } from "@/lib/auth/session";
import { todayISO } from "@/lib/dates";
import { getPaymentsOverview } from "@/lib/services/payments";
import { searchCustomers } from "@/lib/services/search";
import { PaymentsScreen } from "./payments-screen";

export const metadata = { title: "Payments" };

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const today = todayISO();
  const [{ deleted }, , overview, initialDue] = await Promise.all([
    searchParams,
    requireUser(),
    getPaymentsOverview(today),
    searchCustomers({ filter: "dues", today }),
  ]);

  return (
    <>
      {deleted === "1" && <ToastOnMount message="Payment deleted" />}
      <PaymentsScreen overview={overview} initialDue={initialDue} today={today} />
    </>
  );
}
