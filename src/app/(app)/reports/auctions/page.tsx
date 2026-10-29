import { Gavel } from "lucide-react";
import { GroupFilter, ReportShell } from "@/components/reports/report-shell";
import { getAuctionHistory } from "@/lib/services/reports";
import { reportsGate } from "../owner-only";

export const metadata = { title: "Auction history" };

const href = (id?: string) => (id ? `/reports/auctions?group=${id}` : "/reports/auctions");

export default async function AuctionHistoryPage({ searchParams }: { searchParams: Promise<{ group?: string }> }) {
  const gate = await reportsGate();
  if (gate) return gate;
  const { group } = await searchParams;
  const { groups, groupId, doc } = await getAuctionHistory(group);
  return (
    <ReportShell
      doc={doc}
      icon={Gavel}
      tint="from-amber-400 via-orange-500 to-pink-500 shadow-orange-500/30"
      filters={<GroupFilter groups={groups} selected={groupId} hrefFor={href} />}
    />
  );
}
