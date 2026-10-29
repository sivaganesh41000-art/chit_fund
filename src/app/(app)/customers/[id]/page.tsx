import { ChevronRight, FileText, HeartHandshake, Home, LayoutGrid, Mail, MessageCircle, Phone, Receipt, Trophy, UserRound } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { UserAvatar } from "@/components/features/user-avatar";
import { Card, SectionHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { ToastOnMount } from "@/components/ui/toast-on-mount";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import type { PaymentTarget } from "@/lib/collect";
import { todayISO } from "@/lib/dates";
import { formatDate, formatINR, formatINRCompact, formatPhone } from "@/lib/format";
import { getCustomerProfile, type CustomerGroupRow } from "@/lib/services/customers";
import { cn } from "@/lib/utils";
import { CollectButton } from "./collect-button";
import { EditCustomerSheet } from "./edit-customer-sheet";
import { JoinGroupSheet } from "./join-group-sheet";
import { RemoveMembershipButton } from "./remove-membership-button";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const profile = await getCustomerProfile((await params).id);
  return { title: profile?.customer.name ?? "Customer" };
}

export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ new?: string }>;
}) {
  const [{ id }, { new: isNew }, me] = await Promise.all([params, searchParams, requireUser()]);
  const profile = await getCustomerProfile(id);
  if (!profile) notFound();

  const { customer, groups, totals, payments, joinable } = profile;
  const canManage = can(me.role, "customers.manage");
  const canRecord = can(me.role, "payments.record");
  const today = todayISO();
  const whatsapp = `https://wa.me/91${customer.phone}`;

  return (
    <div className="space-y-6">
      {isNew === "1" && <ToastOnMount message={`${customer.name} added`} />}

      <section className="relative overflow-hidden rounded-[1.75rem] bg-brand p-5 text-white shadow-xl shadow-violet-600/30">
        <div className="absolute -right-12 -top-14 h-44 w-44 rounded-full border-[18px] border-white/10" aria-hidden />
        <div className="relative flex items-center gap-4">
          <UserAvatar name={customer.name} className="h-16 w-16 rounded-[1.25rem] text-xl ring-2 ring-white/40" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-2xl font-extrabold leading-tight tracking-tight">{customer.name}</h2>
            <p className="tabular text-sm text-white/85">{formatPhone(customer.phone)}</p>
            {customer.area && <p className="truncate text-sm text-white/75">{customer.area}</p>}
          </div>
        </div>

        <div className="relative mt-4 flex flex-wrap gap-2">
          <a href={`tel:${customer.phone}`} className="inline-flex h-9 items-center gap-1.5 rounded-2xl bg-white px-3 text-sm font-semibold text-violet-700 transition active:scale-95">
            <Phone className="h-4 w-4" /> Call
          </a>
          <a
            href={whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-2xl bg-[#25D366] px-3 text-sm font-semibold text-white transition active:scale-95"
          >
            <MessageCircle className="h-4 w-4" /> WhatsApp
          </a>
          {can(me.role, "reports.view") && (
            <Link
              href={`/reports/statement?customer=${customer.id}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-2xl bg-white/20 px-3 text-sm font-semibold text-white transition active:scale-95"
            >
              <FileText className="h-4 w-4" /> Statement
            </Link>
          )}
          {canManage && <EditCustomerSheet customer={customer} canDelete={groups.length === 0 && payments.length === 0} />}
        </div>

        <dl className="relative mt-5 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-white/15 px-2 py-2.5">
            <dt className="text-[11px] text-white/80">Total due</dt>
            <dd className="tabular text-lg font-extrabold">{formatINRCompact(totals.outstanding)}</dd>
          </div>
          <div className={cn("rounded-2xl px-2 py-2.5", totals.overdue > 0 ? "bg-red-500/40" : "bg-white/15")}>
            <dt className="text-[11px] text-white/80">Overdue</dt>
            <dd className="tabular text-lg font-extrabold">{formatINRCompact(totals.overdue)}</dd>
          </div>
          <div className="rounded-2xl bg-white/15 px-2 py-2.5">
            <dt className="text-[11px] text-white/80">Paid so far</dt>
            <dd className="tabular text-lg font-extrabold">{formatINRCompact(totals.paid)}</dd>
          </div>
        </dl>
      </section>

      <section>
        <SectionHeader
          title={`Groups (${groups.length})`}
          action={canManage && <JoinGroupSheet customerId={customer.id} customerName={customer.name} groups={joinable} />}
        />
        {groups.length === 0 ? (
          <Card>
            <EmptyState icon={LayoutGrid} title="Not in any group yet" description={canManage ? "Use “Add to group” to give them a ticket." : undefined} />
          </Card>
        ) : (
          <div className="space-y-3">
            {groups.map((g) => (
              <GroupMembershipCard
                key={g.membershipId}
                row={g}
                customerName={customer.name}
                canManage={canManage}
                collect={
                  canRecord && g.groupStatus === "Active"
                    ? {
                        today,
                        target: {
                          membershipId: g.membershipId,
                          customerName: customer.name,
                          customerPhone: customer.phone,
                          groupName: g.groupName,
                          ticketNo: g.ticketNo,
                          paidTotal: g.paidTotal,
                          schedule: g.schedule,
                        },
                      }
                    : undefined
                }
              />
            ))}
          </div>
        )}
      </section>

      <section>
        <SectionHeader title="Details" />
        <Card className="divide-y divide-line p-0">
          {[
            { icon: Phone, label: "Mobile", value: formatPhone(customer.phone) },
            { icon: Mail, label: "Email", value: customer.email },
            { icon: Home, label: "Address", value: customer.address },
            { icon: HeartHandshake, label: "Nominee", value: customer.nominee },
            { icon: UserRound, label: "Customer since", value: customer.createdAt ? formatDate(customer.createdAt) : undefined },
          ].map(({ icon: Icon, label, value }) => (
            <div key={label} className="flex items-start gap-3 px-4 py-3 text-sm">
              <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
              <span className="w-28 shrink-0 text-muted">{label}</span>
              <span className={cn("min-w-0 flex-1 break-words text-right font-semibold", !value && "font-normal text-muted")}>{value || "—"}</span>
            </div>
          ))}
        </Card>
      </section>

      <section>
        <SectionHeader title={`Payment history (${payments.length})`} />
        {payments.length === 0 ? (
          <Card>
            <EmptyState icon={Receipt} title="No payments yet" />
          </Card>
        ) : (
          <Card className="px-4 py-1">
            <ul className="divide-y divide-line">
              {payments.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-paid-bg text-paid">
                    <Receipt className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">{p.groupName}</p>
                    <p className="truncate text-xs text-muted">
                      Month {p.monthNo} · {formatDate(p.paidOn)} · {p.mode}
                      {p.recordedBy && ` · by ${p.recordedBy}`}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="tabular text-sm font-extrabold">{formatINR(p.amount)}</p>
                    <p className="text-[10px] text-muted">{p.receiptNo}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>
    </div>
  );
}

function GroupMembershipCard({
  row: g,
  customerName,
  canManage,
  collect,
}: {
  row: CustomerGroupRow;
  customerName: string;
  canManage: boolean;
  /** Set when the viewer may record payments for this (active) group. */
  collect?: { target: PaymentTarget; today: string };
}) {
  const paidShare = g.monthsDue > 0 ? Math.min(g.monthsPaid / g.monthsDue, 1) : 1;
  const label = g.status === "overdue" ? `${g.daysOverdue}d overdue` : g.status === "due" ? "In grace" : undefined;
  return (
    <Card className="p-0">
      <Link href={`/groups/${g.groupId}`} className="block rounded-3xl p-4 transition hover:bg-fg/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 truncate text-[15px] font-bold">
              {g.groupName}
              {g.hasWon && <Trophy className="h-4 w-4 shrink-0 text-amber-400" aria-label="Won an auction" />}
            </p>
            <p className="tabular text-xs text-muted">
              Ticket #{g.ticketNo} · {formatINR(g.installment)}/month{g.groupStatus === "Completed" && " · Completed"}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <span className={cn("tabular text-sm font-extrabold", g.outstanding > 0 ? "text-fg" : "text-paid")}>
              {g.outstanding > 0 ? formatINR(g.outstanding) : "All paid"}
            </span>
            <StatusBadge status={g.status} label={label} />
          </div>
          <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-muted" />
        </div>
        <div className="mt-3">
          <div className="mb-1 flex justify-between text-[11px] font-semibold text-muted">
            <span className="tabular">
              {g.monthsPaid} of {g.monthsDue} due months paid
            </span>
            <span className="tabular">{g.durationMonths} months total</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-fg/10">
            <div className={cn("h-full rounded-full", g.overdueAmount > 0 ? "bg-overdue" : "bg-paid")} style={{ width: `${paidShare * 100}%` }} />
          </div>
        </div>
      </Link>
      {((canManage && g.removable) || collect) && (
        <div className="flex items-center justify-end gap-2 border-t border-line px-3 py-1.5">
          {canManage && g.removable && (
            <RemoveMembershipButton membershipId={g.membershipId} customerName={customerName} groupName={g.groupName} ticketNo={g.ticketNo} />
          )}
          {collect && <CollectButton target={collect.target} today={collect.today} />}
        </div>
      )}
    </Card>
  );
}
