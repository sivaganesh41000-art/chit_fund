import { TriangleAlert } from "lucide-react";
import { GroupFilter, ReportShell } from "@/components/reports/report-shell";
import { getDefaultersReport } from "@/lib/services/reports";
import { reportsGate } from "../owner-only";

export const metadata = { title: "Defaulters" };

const href = (id?: string) => (id ? `/reports/defaulters?group=${id}` : "/reports/defaulters");

export default async function DefaultersPage({ searchParams }: { searchParams: Promise<{ group?: string }> }) {
  const gate = await reportsGate();
  if (gate) return gate;
  const { group } = await searchParams;
  const { groups, groupId, doc } = await getDefaultersReport(group);
  return (
    <ReportShell
      doc={doc}
      icon={TriangleAlert}
      tint="from-rose-500 via-red-500 to-orange-500 shadow-rose-500/30"
      filters={<GroupFilter groups={groups} selected={groupId} hrefFor={href} />}
    />
  );
}
