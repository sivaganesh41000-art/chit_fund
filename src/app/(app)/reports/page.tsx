import { BarChart3, CalendarRange, ChevronRight, FileUser, Gavel, LayoutGrid, TriangleAlert, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { RowIcon } from "@/app/(app)/more/settings-row";
import { Card } from "@/components/ui/card";
import { todayISO } from "@/lib/dates";
import { formatINR, formatMonthYear, formatNumber } from "@/lib/format";
import { getReportsHome } from "@/lib/services/reports";
import { reportsGate } from "./owner-only";

export const metadata = { title: "Reports" };

/** Owner's report hub: five reports, each exportable to Excel and PDF. */
export default async function ReportsPage() {
  const gate = await reportsGate();
  if (gate) return gate;

  const today = todayISO();
  const { stats, auctionCount } = await getReportsHome(today);

  const reports: { href: string; title: string; hint: string; icon: LucideIcon; tint: string }[] = [
    {
      href: "/reports/collection",
      title: "Group collection",
      hint: `Month-wise and member-wise for any of ${formatNumber(stats.activeGroups)} active groups`,
      icon: LayoutGrid,
      tint: "from-indigo-500 to-violet-500",
    },
    {
      href: "/reports/defaulters",
      title: "Defaulters list",
      hint: stats.defaulters ? `${formatNumber(stats.defaulters)} overdue · ${formatINR(stats.totalOverdue)}` : "Nobody is overdue right now",
      icon: TriangleAlert,
      tint: "from-rose-500 to-orange-500",
    },
    {
      href: "/reports/statement",
      title: "Customer statement",
      hint: `All groups and payments for one of ${formatNumber(stats.totalCustomers)} customers`,
      icon: FileUser,
      tint: "from-teal-500 to-emerald-500",
    },
    {
      href: "/reports/monthly",
      title: "Monthly summary",
      hint: `${formatMonthYear(today)}: ${formatINR(stats.monthCollected)} received so far`,
      icon: CalendarRange,
      tint: "from-sky-500 to-indigo-500",
    },
    {
      href: "/reports/auctions",
      title: "Auction history",
      hint: `${formatNumber(auctionCount)} auctions across all groups`,
      icon: Gavel,
      tint: "from-amber-500 to-orange-500",
    },
  ];

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-[1.75rem] bg-brand p-5 text-white shadow-xl shadow-violet-500/30">
        <div className="absolute -right-10 -top-12 h-40 w-40 rounded-full border-[16px] border-white/15" aria-hidden />
        <BarChart3 className="absolute bottom-3 right-4 h-20 w-20 -rotate-6 text-white/15" aria-hidden />
        <p className="relative text-sm font-semibold text-white/85">Reports</p>
        <h2 className="relative mt-1 text-2xl font-extrabold leading-tight tracking-tight">Your business at a glance</h2>
        <p className="relative mt-1 max-w-[17rem] text-sm text-white/85">Open a report, then save it as Excel or PDF, or share it on WhatsApp.</p>
      </section>

      <Card className="space-y-1 p-2">
        {reports.map((r) => (
          <Link
            key={r.href}
            href={r.href}
            className="flex items-center gap-3 rounded-2xl px-2 py-3 transition hover:bg-fg/[0.04] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RowIcon icon={r.icon} tint={r.tint} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold">{r.title}</span>
              <span className="block text-xs text-muted">{r.hint}</span>
            </span>
            <ChevronRight className="h-5 w-5 text-muted" />
          </Link>
        ))}
      </Card>
    </div>
  );
}
