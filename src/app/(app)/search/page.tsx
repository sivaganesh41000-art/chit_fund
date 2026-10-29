import { ToastOnMount } from "@/components/ui/toast-on-mount";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { searchCustomers, type SearchFilter } from "@/lib/services/search";
import { SearchScreen } from "./search-screen";

export const metadata = { title: "Customer Search" };

const FILTERS: SearchFilter[] = ["all", "dues", "multi"];

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; filter?: string; deleted?: string }>;
}) {
  const { q = "", filter: rawFilter, deleted } = await searchParams;
  const filter = FILTERS.includes(rawFilter as SearchFilter) ? (rawFilter as SearchFilter) : "all";
  const [me, initial] = await Promise.all([requireUser(), searchCustomers({ q, filter })]);

  return (
    <>
      {deleted === "1" && <ToastOnMount message="Customer deleted" />}
      <SearchScreen initialQuery={q} initialFilter={filter} initial={initial} canAdd={can(me.role, "customers.manage")} />
    </>
  );
}
