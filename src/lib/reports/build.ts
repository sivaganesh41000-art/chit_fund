import type { Auction, Customer, Group, Membership, Payment, User } from "@/lib/db/types";
import { addMonths, makeISODate, parseISODate } from "@/lib/dates";
import { amountForMonth, amountThroughMonth, currentMonthNo, dueDateForMonth, memberDues, monthsDue, monthsFullyPaid } from "@/lib/dues";
import { formatDate, formatINR, formatMonthYear, formatPhone } from "@/lib/format";
import { buildOverdueReport } from "@/lib/notify/overdue";
import type { CustomerProfile } from "@/lib/services/customers";
import type { PaymentStatus } from "@/types";
import { fileSlug, type ReportDoc, type ReportRow } from "./doc";

/**
 * The five reports, worked out from plain records (pure, no I/O, tested). Each returns
 * a ReportDoc: the figures and tables the screen shows and the exports contain.
 */

export interface ReportRecords {
  groups: Group[];
  memberships: Membership[];
  customers: Customer[];
  auctions: Auction[];
  users: Pick<User, "id" | "name">[];
}

export const STATUS_LABEL: Record<PaymentStatus, string> = {
  paid: "Paid",
  due: "Due",
  partial: "Partial",
  overdue: "Overdue",
  upcoming: "Not due",
};

const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
const stamp = (today: string) => formatDate(today);

function lookups(r: ReportRecords) {
  return {
    customer: new Map(r.customers.map((c) => [c.id, c])),
    member: new Map(r.memberships.map((m) => [m.id, m])),
    group: new Map(r.groups.map((g) => [g.id, g])),
    user: new Map(r.users.map((u) => [u.id, u.name])),
  };
}

// ── 1. Group collection report ──────────────────────────────────────────

export interface CollectionMonth {
  monthNo: number;
  dueDate: string;
  expected: number;
  collected: number;
  pending: number;
  percent: number;
  isDue: boolean;
}

export interface CollectionReport {
  groupId: string;
  groupName: string;
  currentMonth: number;
  durationMonths: number;
  months: CollectionMonth[];
  doc: ReportDoc;
}

export function collectionReport(r: ReportRecords, groupId: string, today: string, generatedAt: string): CollectionReport | null {
  const group = r.groups.find((g) => g.id === groupId);
  if (!group) return null;
  const { customer, user } = lookups(r);
  const members = r.memberships.filter((m) => m.groupId === groupId).sort((a, b) => a.ticketNo - b.ticketNo);
  const auctions = new Map(r.auctions.filter((a) => a.groupId === groupId).map((a) => [a.monthNo, a]));
  const wonMonth = new Map([...auctions.values()].map((a) => [a.winnerMembershipId, a.monthNo]));
  const due = monthsDue(group, today);

  const months: CollectionMonth[] = Array.from({ length: group.durationMonths }, (_, i) => {
    const n = i + 1;
    const amount = amountForMonth(group, n);
    const before = amountThroughMonth(group, n - 1);
    const expected = amount * members.length;
    // Payments fill months oldest first, exactly like the payment grid.
    const collected = members.reduce((s, m) => s + Math.min(Math.max(m.paidTotal - before, 0), amount), 0);
    const isDue = n <= due;
    return { monthNo: n, dueDate: dueDateForMonth(group, n), expected, collected, pending: isDue ? expected - collected : 0, percent: percent(collected, expected), isDue };
  });

  let outstanding = 0;
  let overdue = 0;
  let defaulters = 0;
  const memberRows: ReportRow[] = members.map((m) => {
    const c = customer.get(m.customerId);
    const d = memberDues(group, m.paidTotal, today);
    outstanding += d.outstanding;
    overdue += d.overdueAmount;
    if (d.overdueAmount > 0) defaulters++;
    const won = wonMonth.get(m.id);
    return {
      ticket: m.ticketNo,
      name: c?.name ?? "Unknown customer",
      phone: c ? formatPhone(c.phone) : "",
      monthsPaid: `${monthsFullyPaid(group, m.paidTotal)} of ${due}`,
      paid: m.paidTotal,
      outstanding: d.outstanding,
      overdue: d.overdueAmount,
      days: d.daysOverdue || null,
      status: STATUS_LABEL[d.status],
      won: won ? `Month ${won}` : m.hasWonAuction ? "Yes" : "",
      __href: `/customers/${m.customerId}`,
    };
  });

  const expectedSoFar = amountThroughMonth(group, due) * members.length;
  const collectedSoFar = months.filter((x) => x.isDue).reduce((s, x) => s + x.collected, 0);
  const received = members.reduce((s, m) => s + m.paidTotal, 0);
  const winnerName = (a?: Auction) => {
    const m = a && r.memberships.find((x) => x.id === a.winnerMembershipId);
    return m ? `#${m.ticketNo} ${customer.get(m.customerId)?.name ?? "Unknown"}` : "";
  };
  const current = currentMonthNo(group, today);

  return {
    groupId,
    groupName: group.name,
    currentMonth: current,
    durationMonths: group.durationMonths,
    months,
    doc: {
      title: `Collection report — ${group.name}`,
      subtitle: `${formatINR(group.chitValue)} chit · ${members.length} members · ${formatINR(group.monthlyInstallment)} a month · Month ${current} of ${group.durationMonths} · as of ${stamp(today)}`,
      fileName: fileSlug("Collection", group.name, stamp(today)),
      generatedAt,
      landscape: true,
      facts: [
        { label: "Received so far", value: received, kind: "money", tone: "paid" },
        { label: "Due so far", value: expectedSoFar, kind: "money" },
        { label: "Outstanding", value: outstanding, kind: "money" },
        { label: "Overdue", value: overdue, kind: "money", tone: overdue ? "overdue" : undefined },
        { label: "Defaulters", value: defaulters, kind: "int", tone: defaulters ? "overdue" : undefined },
        { label: "Collection rate", value: `${percent(collectedSoFar, expectedSoFar)}%` },
      ],
      tables: [
        {
          title: "Month-wise collection",
          sheet: "Months",
          columns: [
            { key: "month", label: "Month", kind: "int", width: 7 },
            { key: "due", label: "Due date", kind: "date", width: 12 },
            { key: "expected", label: "Expected", kind: "money", width: 13 },
            { key: "collected", label: "Collected", kind: "money", width: 13 },
            { key: "pending", label: "Pending", kind: "money", width: 13 },
            { key: "percent", label: "Collected %", width: 11 },
            { key: "winner", label: "Auction winner", width: 24 },
            { key: "discount", label: "Discount", kind: "money", width: 12 },
            { key: "commission", label: "Commission", kind: "money", width: 12 },
            { key: "dividend", label: "Dividend each", kind: "money", width: 12 },
            { key: "prize", label: "Prize paid", kind: "money", width: 13 },
            { key: "enteredBy", label: "Entered by", width: 14 },
          ],
          rows: months.map((x) => {
            const a = auctions.get(x.monthNo);
            return {
              month: x.monthNo,
              due: x.dueDate,
              expected: x.expected,
              collected: x.collected,
              pending: x.isDue ? x.pending : null,
              percent: x.isDue || x.collected ? `${x.percent}%` : "Not due",
              winner: winnerName(a),
              discount: a?.bidDiscount ?? null,
              commission: a?.commission ?? null,
              dividend: a?.dividend ?? null,
              prize: a?.prizeAmountPaid ?? null,
              enteredBy: a?.enteredById ? (user.get(a.enteredById) ?? "") : "",
            };
          }),
          totals: {
            month: null,
            due: "Total due so far",
            expected: expectedSoFar,
            collected: collectedSoFar,
            pending: expectedSoFar - collectedSoFar,
            percent: `${percent(collectedSoFar, expectedSoFar)}%`,
            discount: [...auctions.values()].reduce((s, a) => s + a.bidDiscount, 0),
            commission: [...auctions.values()].reduce((s, a) => s + a.commission, 0),
            prize: [...auctions.values()].reduce((s, a) => s + a.prizeAmountPaid, 0),
          },
        },
        {
          title: "Members",
          columns: [
            { key: "ticket", label: "Ticket", kind: "int", width: 7 },
            { key: "name", label: "Name", width: 24 },
            { key: "phone", label: "Phone", width: 13 },
            { key: "monthsPaid", label: "Months paid", width: 11 },
            { key: "paid", label: "Paid", kind: "money", width: 13 },
            { key: "outstanding", label: "Outstanding", kind: "money", width: 13 },
            { key: "overdue", label: "Overdue", kind: "money", width: 13 },
            { key: "days", label: "Days late", kind: "int", width: 9 },
            { key: "status", label: "Status", kind: "status", width: 10 },
            { key: "won", label: "Won", width: 10 },
          ],
          rows: memberRows,
          totals: { name: `${members.length} members`, paid: received, outstanding, overdue },
          emptyText: "No members yet",
        },
      ],
    },
  };
}

// ── 2. Defaulters list ──────────────────────────────────────────────────

export function defaultersReport(r: ReportRecords, today: string, generatedAt: string, groupId?: string): ReportDoc {
  const report = buildOverdueReport(r, today);
  const groups = groupId ? report.groups.filter((g) => g.groupId === groupId) : report.groups;
  const { customer } = lookups(r);
  const rows: ReportRow[] = groups.flatMap((g) =>
    g.members.map((m) => ({
      group: g.groupName,
      ticket: m.ticketNo,
      name: m.name,
      phone: formatPhone(m.phone),
      area: customer.get(m.customerId)?.area ?? "",
      months: m.monthsOverdue,
      days: m.daysOverdue,
      amount: m.amount,
      __href: `/customers/${m.customerId}`,
    })),
  );
  const total = groups.reduce((s, g) => s + g.total, 0);
  const people = new Set(groups.flatMap((g) => g.members.map((m) => m.customerId)));
  const scope = groupId ? (r.groups.find((g) => g.id === groupId)?.name ?? "Group") : "All active groups";
  return {
    title: "Defaulters list",
    subtitle: `${scope} · past due day + grace days · as of ${stamp(today)}`,
    fileName: fileSlug("Defaulters", groupId ? scope : "All-groups", stamp(today)),
    generatedAt,
    facts: [
      { label: "Overdue members", value: rows.length, kind: "int", tone: rows.length ? "overdue" : undefined },
      { label: "Customers", value: people.size, kind: "int" },
      { label: "Groups", value: groups.length, kind: "int" },
      { label: "Total overdue", value: total, kind: "money", tone: total ? "overdue" : undefined },
      { label: "Longest overdue", value: rows.length ? `${Math.max(...rows.map((x) => Number(x.days)))} days` : "—" },
    ],
    tables: [
      {
        title: "Overdue members",
        sheet: "Defaulters",
        columns: [
          { key: "group", label: "Group", width: 16 },
          { key: "ticket", label: "Ticket", kind: "int", width: 7 },
          { key: "name", label: "Name", width: 24 },
          { key: "phone", label: "Phone", width: 13 },
          { key: "area", label: "Area", width: 14 },
          { key: "months", label: "Months", kind: "int", width: 8 },
          { key: "days", label: "Days late", kind: "int", width: 9 },
          { key: "amount", label: "Overdue", kind: "money", width: 13 },
        ],
        rows,
        totals: { name: `${rows.length} members`, amount: total },
        emptyText: "Nobody is overdue. Well done!",
      },
    ],
  };
}

// ── 3. Customer statement ───────────────────────────────────────────────

export function customerStatement(p: CustomerProfile, today: string, generatedAt: string): ReportDoc {
  const c = p.customer;
  return {
    title: `Statement — ${c.name}`,
    subtitle: [formatPhone(c.phone), c.area, `as of ${stamp(today)}`].filter(Boolean).join(" · "),
    fileName: fileSlug("Statement", c.name, stamp(today)),
    generatedAt,
    facts: [
      { label: "Groups", value: p.groups.length, kind: "int" },
      { label: "Total paid", value: p.totals.paid, kind: "money", tone: "paid" },
      { label: "Outstanding", value: p.totals.outstanding, kind: "money" },
      { label: "Overdue", value: p.totals.overdue, kind: "money", tone: p.totals.overdue ? "overdue" : undefined },
    ],
    tables: [
      {
        title: "Groups",
        columns: [
          { key: "group", label: "Group", width: 16 },
          { key: "ticket", label: "Ticket", kind: "int", width: 7 },
          { key: "installment", label: "Monthly", kind: "money", width: 11 },
          { key: "months", label: "Months paid", width: 12 },
          { key: "paid", label: "Paid", kind: "money", width: 13 },
          { key: "outstanding", label: "Outstanding", kind: "money", width: 13 },
          { key: "overdue", label: "Overdue", kind: "money", width: 13 },
          { key: "status", label: "Status", kind: "status", width: 10 },
          { key: "won", label: "Auction", width: 9 },
        ],
        rows: p.groups.map((g) => ({
          group: g.groupName,
          ticket: g.ticketNo,
          installment: g.installment,
          months: `${g.monthsPaid} of ${g.durationMonths}`,
          paid: g.paidTotal,
          outstanding: g.outstanding,
          overdue: g.overdueAmount,
          status: STATUS_LABEL[g.status],
          won: g.hasWon ? "Won" : "",
          __href: `/groups/${g.groupId}`,
        })),
        totals: { group: "Total", paid: p.totals.paid, outstanding: p.totals.outstanding, overdue: p.totals.overdue },
        emptyText: "Not in any group",
      },
      {
        title: "Payment history",
        sheet: "Payments",
        columns: [
          { key: "date", label: "Date", kind: "date", width: 12 },
          { key: "receipt", label: "Receipt", width: 14 },
          { key: "group", label: "Group", width: 16 },
          { key: "month", label: "Month", kind: "int", width: 7 },
          { key: "mode", label: "Mode", width: 8 },
          { key: "reference", label: "Reference", width: 14 },
          { key: "amount", label: "Amount", kind: "money", width: 13 },
        ],
        rows: p.payments.map((x) => ({
          date: x.paidOn,
          receipt: x.receiptNo,
          group: x.groupName,
          month: x.monthNo,
          mode: x.mode,
          reference: x.reference ?? "",
          amount: x.amount,
          __href: `/receipts/${x.id}`,
        })),
        totals: { date: null, receipt: `${p.payments.length} payments`, amount: p.payments.reduce((s, x) => s + x.amount, 0) },
        emptyText: "No payments yet",
      },
    ],
  };
}

// ── 4. Monthly summary ──────────────────────────────────────────────────

/** "2026-10" → its first and last day. */
export function monthRange(month: string) {
  const { year, month: m } = parseISODate(`${month}-01`);
  const next = addMonths(year, m, 1);
  const last = new Date(Date.UTC(next.year, next.month - 1, 0)).getUTCDate();
  return { from: makeISODate(year, m, 1), to: makeISODate(year, m, last) };
}

export function shiftMonth(month: string, delta: number) {
  const { year, month: m } = parseISODate(`${month}-01`);
  const next = addMonths(year, m, delta);
  return `${next.year}-${String(next.month).padStart(2, "0")}`;
}

export interface MonthlySummary {
  month: string;
  label: string;
  byMode: { mode: string; count: number; amount: number }[];
  doc: ReportDoc;
}

/** `payments` = every payment whose PaidOn falls in `month` ("YYYY-MM"). */
export function monthlySummary(r: ReportRecords, payments: Payment[], month: string, today: string, generatedAt: string): MonthlySummary {
  const { customer, member, group, user } = lookups(r);
  const label = formatMonthYear(`${month}-01`);
  const received = payments.reduce((s, p) => s + p.amount, 0);

  const receivedByGroup = new Map<string, number>();
  for (const p of payments) receivedByGroup.set(p.groupId, (receivedByGroup.get(p.groupId) ?? 0) + p.amount);

  let dueTotal = 0;
  let paidForMonth = 0;
  let prizeTotal = 0;
  let auctionCount = 0;
  const groupRows: ReportRow[] = [];
  for (const g of [...r.groups].sort((a, b) => a.name.localeCompare(b.name))) {
    const members = r.memberships.filter((m) => m.groupId === g.id);
    // Which chit month (if any) of this group falls due in this calendar month.
    let n = 0;
    for (let i = 1; i <= g.durationMonths; i++) if (dueDateForMonth(g, i).startsWith(month)) n = i;
    const got = receivedByGroup.get(g.id) ?? 0;
    if (!n && !got) continue;
    const amount = n ? amountForMonth(g, n) : 0;
    const before = n ? amountThroughMonth(g, n - 1) : 0;
    const due = amount * members.length;
    const paid = n ? members.reduce((s, m) => s + Math.min(Math.max(m.paidTotal - before, 0), amount), 0) : 0;
    const a = n ? r.auctions.find((x) => x.groupId === g.id && x.monthNo === n) : undefined;
    const winner = a && member.get(a.winnerMembershipId);
    dueTotal += due;
    paidForMonth += paid;
    if (a) {
      auctionCount++;
      prizeTotal += a.prizeAmountPaid;
    }
    groupRows.push({
      group: g.name,
      month: n ? `${n} of ${g.durationMonths}` : "—",
      members: members.length,
      due: n ? due : null,
      paid: n ? paid : null,
      percent: n ? `${percent(paid, due)}%` : "",
      received: got,
      winner: winner ? `#${winner.ticketNo} ${customer.get(winner.customerId)?.name ?? "Unknown"}` : "",
      discount: a?.bidDiscount ?? null,
      prize: a?.prizeAmountPaid ?? null,
      __href: `/groups/${g.id}`,
    });
  }

  const tally = (key: (p: Payment) => string) => {
    const map = new Map<string, { count: number; amount: number }>();
    for (const p of payments) {
      const k = key(p);
      const t = map.get(k) ?? { count: 0, amount: 0 };
      t.count++;
      t.amount += p.amount;
      map.set(k, t);
    }
    return [...map].map(([name, t]) => ({ name, ...t })).sort((a, b) => b.amount - a.amount);
  };
  const byMode = tally((p) => p.mode);
  const byCollector = tally((p) => (p.recordedById ? (user.get(p.recordedById) ?? "Former user") : "Not recorded"));
  const isCurrent = today.startsWith(month);

  return {
    month,
    label,
    byMode: byMode.map((x) => ({ mode: x.name, count: x.count, amount: x.amount })),
    doc: {
      title: `Monthly summary — ${label}`,
      subtitle: isCurrent ? `Month so far · as of ${stamp(today)}` : `${formatDate(monthRange(month).from)} to ${formatDate(monthRange(month).to)}`,
      fileName: fileSlug("Monthly-summary", label),
      generatedAt,
      landscape: true,
      facts: [
        { label: "Received", value: received, kind: "money", tone: "paid" },
        { label: "Payments", value: payments.length, kind: "int" },
        { label: "Installments due", value: dueTotal, kind: "money" },
        { label: "Of which paid", value: `${percent(paidForMonth, dueTotal)}%` },
        { label: "Auctions", value: auctionCount, kind: "int" },
        { label: "Prize money paid", value: prizeTotal, kind: "money" },
      ],
      tables: [
        {
          title: "Groups",
          columns: [
            { key: "group", label: "Group", width: 16 },
            { key: "month", label: "Chit month", width: 10 },
            { key: "members", label: "Members", kind: "int", width: 8 },
            { key: "due", label: "Due this month", kind: "money", width: 14 },
            { key: "paid", label: "Paid so far", kind: "money", width: 13 },
            { key: "percent", label: "Paid %", width: 8 },
            { key: "received", label: "Received in month", kind: "money", width: 15 },
            { key: "winner", label: "Auction winner", width: 22 },
            { key: "discount", label: "Discount", kind: "money", width: 12 },
            { key: "prize", label: "Prize paid", kind: "money", width: 13 },
          ],
          rows: groupRows,
          totals: { group: "Total", due: dueTotal, paid: paidForMonth, percent: `${percent(paidForMonth, dueTotal)}%`, received, prize: prizeTotal },
          emptyText: "No group had an installment due or a payment this month",
        },
        {
          title: "By payment mode",
          sheet: "Modes",
          columns: [
            { key: "name", label: "Mode", width: 12 },
            { key: "count", label: "Payments", kind: "int", width: 10 },
            { key: "amount", label: "Amount", kind: "money", width: 14 },
          ],
          rows: byMode,
          totals: { name: "Total", count: payments.length, amount: received },
          emptyText: "No payments this month",
        },
        {
          title: "By collector",
          sheet: "Collectors",
          columns: [
            { key: "name", label: "Recorded by", width: 18 },
            { key: "count", label: "Payments", kind: "int", width: 10 },
            { key: "amount", label: "Amount", kind: "money", width: 14 },
          ],
          rows: byCollector,
          totals: { name: "Total", count: payments.length, amount: received },
          emptyText: "No payments this month",
        },
        {
          title: "Payments received",
          sheet: "Payments",
          columns: [
            { key: "date", label: "Date", kind: "date", width: 12 },
            { key: "receipt", label: "Receipt", width: 14 },
            { key: "customer", label: "Customer", width: 22 },
            { key: "group", label: "Group", width: 16 },
            { key: "month", label: "Month", kind: "int", width: 7 },
            { key: "mode", label: "Mode", width: 8 },
            { key: "by", label: "Recorded by", width: 14 },
            { key: "amount", label: "Amount", kind: "money", width: 13 },
          ],
          rows: [...payments]
            .sort((a, b) => a.paidOn.localeCompare(b.paidOn) || a.createdAt.localeCompare(b.createdAt))
            .map((p) => ({
              date: p.paidOn,
              receipt: p.receiptNo,
              customer: customer.get(p.customerId)?.name ?? "Unknown",
              group: group.get(p.groupId)?.name ?? "Unknown",
              month: p.monthNo,
              mode: p.mode,
              by: p.recordedById ? (user.get(p.recordedById) ?? "") : "",
              amount: p.amount,
              __href: `/receipts/${p.id}`,
            })),
          totals: { date: null, receipt: `${payments.length} payments`, amount: received },
          emptyText: "No payments this month",
        },
      ],
    },
  };
}

// ── 5. Auction history ──────────────────────────────────────────────────

export function auctionHistory(r: ReportRecords, today: string, generatedAt: string, groupId?: string): ReportDoc {
  const { customer, member, group, user } = lookups(r);
  const list = r.auctions
    .filter((a) => !groupId || a.groupId === groupId)
    .sort((a, b) => b.auctionDate.localeCompare(a.auctionDate) || (group.get(a.groupId)?.name ?? "").localeCompare(group.get(b.groupId)?.name ?? ""));
  const discount = list.reduce((s, a) => s + a.bidDiscount, 0);
  const commission = list.reduce((s, a) => s + a.commission, 0);
  const prize = list.reduce((s, a) => s + a.prizeAmountPaid, 0);
  const chitTotal = list.reduce((s, a) => s + (group.get(a.groupId)?.chitValue ?? 0), 0);
  const scope = groupId ? (group.get(groupId)?.name ?? "Group") : "All groups";
  return {
    title: "Auction history",
    subtitle: `${scope} · newest first · as of ${stamp(today)}`,
    fileName: fileSlug("Auctions", groupId ? scope : "All-groups", stamp(today)),
    generatedAt,
    landscape: true,
    facts: [
      { label: "Auctions", value: list.length, kind: "int" },
      { label: "Total discount", value: discount, kind: "money" },
      { label: "Prize money paid", value: prize, kind: "money" },
      { label: "Foreman's commission", value: commission, kind: "money" },
      { label: "Average discount", value: `${chitTotal ? ((discount / chitTotal) * 100).toFixed(1) : "0"}% of chit` },
    ],
    tables: [
      {
        title: "Auctions",
        columns: [
          { key: "date", label: "Date", kind: "date", width: 12 },
          { key: "group", label: "Group", width: 16 },
          { key: "month", label: "Month", width: 8 },
          { key: "ticket", label: "Ticket", kind: "int", width: 7 },
          { key: "winner", label: "Winner", width: 22 },
          { key: "phone", label: "Phone", width: 13 },
          { key: "discount", label: "Discount", kind: "money", width: 12 },
          { key: "commission", label: "Commission", kind: "money", width: 12 },
          { key: "dividend", label: "Dividend each", kind: "money", width: 12 },
          { key: "prize", label: "Prize paid", kind: "money", width: 13 },
          { key: "by", label: "Entered by", width: 13 },
          { key: "notes", label: "Notes", width: 26 },
        ],
        rows: list.map((a) => {
          const g = group.get(a.groupId);
          const m = member.get(a.winnerMembershipId);
          const c = m && customer.get(m.customerId);
          return {
            date: a.auctionDate,
            group: g?.name ?? "Unknown",
            month: g ? `${a.monthNo} of ${g.durationMonths}` : String(a.monthNo),
            ticket: m?.ticketNo ?? null,
            winner: c?.name ?? "Unknown",
            phone: c ? formatPhone(c.phone) : "",
            discount: a.bidDiscount,
            commission: a.commission,
            dividend: a.dividend,
            prize: a.prizeAmountPaid,
            by: a.enteredById ? (user.get(a.enteredById) ?? "") : "",
            notes: a.notes ?? "",
            __href: `/groups/${a.groupId}?tab=auctions`,
          };
        }),
        totals: { date: null, group: `${list.length} auctions`, discount, commission, prize },
        emptyText: "No auctions recorded yet",
      },
    ],
  };
}
