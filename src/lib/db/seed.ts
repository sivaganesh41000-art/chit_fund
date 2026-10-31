import bcrypt from "bcryptjs";
import { addDays, addMonths, makeISODate, parseISODate, todayISO } from "@/lib/dates";
import { amountForMonth, dueDateForMonth, memberDues, monthsDue, splitDiscount, type GroupSchedule } from "@/lib/dues";
import { DEFAULT_COMMISSION_PERCENT, type PaymentMode } from "@/lib/rules";
import type { Driver } from "./driver";
import { AuctionF, CustomerF, GroupF, MembershipF, NotificationF, PaymentF, T, UserF } from "./schema";

/**
 * Demo data: 2 users, 5 groups (20/25/30/40/50 members), 120 customers (many in 2–3
 * groups, including two people with the same name), ~460 payments with on-time, late,
 * partial and defaulting members, plus auction history. About 770 records in total.
 *
 * Generation is deterministic for a given `today`, and dates are relative to it,
 * so the dashboard always looks "current".
 */

/** Demo logins. Override with SEED_* variables in .env.local before seeding a real database. */
export function seedLogins() {
  return {
    owner: {
      name: process.env.SEED_OWNER_NAME || "Sridhar",
      email: (process.env.SEED_OWNER_EMAIL || "owner@chitfund.test").toLowerCase(),
      password: process.env.SEED_OWNER_PASSWORD || "demo-owner-2026",
    },
    collector: {
      name: process.env.SEED_COLLECTOR_NAME || "Ramesh",
      email: (process.env.SEED_COLLECTOR_EMAIL || "collector@chitfund.test").toLowerCase(),
      password: process.env.SEED_COLLECTOR_PASSWORD || "demo-collector-2026",
    },
  };
}

const GROUPS = [
  { name: "Lakshmi 1L — Group A", limit: 20, members: 20, chit: 100_000, installment: 5_000, monthsAgo: 5, dueDay: 5, grace: 3 },
  { name: "Ganesh 2.5L — Group B", limit: 25, members: 25, chit: 250_000, installment: 10_000, monthsAgo: 4, dueDay: 10, grace: 3 },
  { name: "Murugan 3L — Group C", limit: 30, members: 30, chit: 300_000, installment: 10_000, monthsAgo: 3, dueDay: 15, grace: 5 },
  { name: "Annapoorna 4L — Group D", limit: 40, members: 40, chit: 400_000, installment: 10_000, monthsAgo: 1, dueDay: 20, grace: 3 },
  { name: "Saraswathi 5L — Group E", limit: 50, members: 46, chit: 500_000, installment: 10_000, monthsAgo: 0, dueDay: 25, grace: 5 },
];

const FIRST = ["Ravi", "Priya", "Karthik", "Anitha", "Murugan", "Selvi", "Divya", "Senthil", "Lakshmi", "Arun", "Kavitha", "Vijay", "Meena", "Suresh", "Deepa", "Ganesh", "Revathi", "Prakash", "Saranya", "Bala", "Gowri", "Mani", "Uma", "Raja", "Jaya", "Dinesh", "Nandhini", "Saravanan", "Malathi", "Kumar", "Shanthi", "Venkat", "Pooja", "Hari", "Geetha", "Ashok", "Radha", "Siva", "Vasanthi", "Manoj"];
const LAST = ["Kumar", "Raja", "Mohan", "Sundar", "Krishnan", "Prakash", "Rajan", "Natarajan", "Subramani", "Velu", "Pandian", "Shankar", "Murthy", "Selvam", "Babu", "Gopal", "Ramesh", "Arumugam", "Chandran", "Durai"];
const AREAS = ["Tambaram", "Velachery", "Anna Nagar", "T. Nagar", "Adyar", "Porur", "Chromepet", "Mylapore", "Guindy", "Perambur", "Ambattur", "Avadi", "Saidapet", "Kodambakkam", "Medavakkam"];

const CUSTOMER_COUNT = 120;
const MAX_GROUPS_PER_CUSTOMER = 3;

/** Small deterministic PRNG (mulberry32). */
function random(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]) => items[Math.floor(next() * items.length)]!,
    shuffle: <T>(items: T[]) => {
      const out = [...items];
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j]!, out[i]!];
      }
      return out;
    },
  };
}

interface PlannedGroup extends GroupSchedule {
  name: string;
  chitValue: number;
  memberLimit: number;
  commissionPercent: number;
  dividends: Record<number, number>;
}
interface PlannedMember {
  group: number;
  customer: number;
  ticketNo: number;
  paidTotal: number;
  hasWon: boolean;
}
interface PlannedPayment {
  member: number;
  monthNo: number;
  amount: number;
  paidOn: string;
  mode: PaymentMode;
  reference?: string;
  byCollector: boolean;
  /** Half of the month's amount (a part-payment). */
  half: boolean;
}

export function buildSeedPlan(today: string) {
  const rng = random(20_261_029);
  const now = parseISODate(today);

  const groups: PlannedGroup[] = GROUPS.map((g) => {
    const start = addMonths(now.year, now.month, -g.monthsAgo);
    return {
      name: g.name,
      chitValue: g.chit,
      memberLimit: g.limit,
      durationMonths: g.limit,
      monthlyInstallment: g.installment,
      startDate: makeISODate(start.year, start.month, 1),
      dueDay: g.dueDay,
      graceDays: g.grace,
      commissionPercent: DEFAULT_COMMISSION_PERCENT,
      dividends: {},
    };
  });

  const usedPhones = new Set<string>();
  const customers = Array.from({ length: CUSTOMER_COUNT }, (_, i) => {
    // Customer #1 deliberately shares customer #0's name, to exercise "same name" handling.
    const first = i === 1 ? FIRST[0]! : rng.pick(FIRST);
    const last = i === 1 ? LAST[0]! : rng.pick(LAST);
    let phone: string;
    do phone = `${rng.int(6, 9)}${String(rng.int(0, 999_999_999)).padStart(9, "0")}`;
    while (usedPhones.has(phone));
    usedPhones.add(phone);
    const name = i === 0 ? `${FIRST[0]} ${LAST[0]}` : `${first} ${last}`;
    return {
      name,
      phone,
      email: rng.next() < 0.4 ? `${name.toLowerCase().replace(/[^a-z]+/g, ".")}${i}@example.com` : undefined,
      area: i === 1 ? AREAS[1]! : i === 0 ? AREAS[0]! : rng.pick(AREAS),
      nominee: rng.next() < 0.6 ? `${rng.pick(FIRST)} ${last}` : undefined,
    };
  });

  // Fill each group with distinct customers; nobody joins more than 3 groups.
  const groupCount = new Array<number>(CUSTOMER_COUNT).fill(0);
  const members: PlannedMember[] = [];
  GROUPS.forEach((g, gi) => {
    const chosen = new Set<number>(gi === 0 ? [0, 1] : []);
    for (const c of rng.shuffle([...Array(CUSTOMER_COUNT).keys()])) {
      if (chosen.size >= g.members) break;
      if (groupCount[c]! < MAX_GROUPS_PER_CUSTOMER) chosen.add(c);
    }
    [...chosen].forEach((c, idx) => {
      groupCount[c]!++;
      members.push({ group: gi, customer: c, ticketNo: idx + 1, paidTotal: 0, hasWon: false });
    });
  });

  // Payments: most members are on time; some are a month late, part-paid, or defaulting.
  const payments: PlannedPayment[] = [];
  members.forEach((m, mi) => {
    const group = groups[m.group]!;
    const due = monthsDue(group, today);
    const roll = rng.next();
    let fullMonths = due;
    let partial = 0;
    if (roll > 0.95) fullMonths = Math.max(0, due - rng.int(2, 3));
    else if (roll > 0.9) {
      fullMonths = Math.max(0, due - 1);
      partial = due > 0 ? group.monthlyInstallment / 2 : 0;
    } else if (roll > 0.82) fullMonths = Math.max(0, due - 1);

    const pay = (monthNo: number, amount: number, half = false) => {
      let paidOn = addDays(dueDateForMonth(group, monthNo), rng.int(-4, 2));
      if (paidOn < group.startDate) paidOn = group.startDate;
      if (paidOn > today) paidOn = today;
      const mode = rng.pick<PaymentMode>(["Cash", "Cash", "Cash", "UPI", "UPI", "Bank"]);
      payments.push({
        member: mi,
        monthNo,
        amount,
        paidOn,
        mode,
        reference: mode === "Cash" ? undefined : `${mode === "UPI" ? "UPI" : "NEFT"}${rng.int(100000, 999999)}`,
        byCollector: rng.next() < 0.3,
        half,
      });
    };
    for (let n = 1; n <= fullMonths; n++) pay(n, group.monthlyInstallment);
    if (partial > 0) pay(fullMonths + 1, partial, true);
  });

  // Auctions for every month before the current one; early months have bigger discounts.
  const auctions = groups.flatMap((group, gi) => {
    const groupMembers = members.map((m, mi) => ({ m, mi })).filter(({ m }) => m.group === gi);
    const held = Math.max(0, monthsDue(group, today) - 1);
    return Array.from({ length: held }, (_, k) => {
      const monthNo = k + 1;
      const candidates = groupMembers.filter(({ m }) => !m.hasWon);
      const winner = rng.pick(candidates);
      winner.m.hasWon = true;
      const rate = Math.max(0.05, 0.28 - 0.03 * monthNo + rng.next() * 0.04);
      const bidDiscount = Math.round((group.chitValue * rate) / 500) * 500;
      const auctionDate = addDays(dueDateForMonth(group, monthNo), 3);
      const split = splitDiscount({ ...group, bidDiscount, memberCount: groupMembers.length });
      if (split.dividend > 0) group.dividends[monthNo] = split.dividend;
      return {
        group: gi,
        monthNo,
        winner: winner.mi,
        ...split,
        bidDiscount,
        prizeAmountPaid: group.chitValue - bidDiscount,
        auctionDate: auctionDate > today ? today : auctionDate,
      };
    });
  });

  // Dividends lower those months' amounts, so payments made against them pay less.
  for (const p of payments) {
    const amount = amountForMonth(groups[members[p.member]!.group]!, p.monthNo);
    p.amount = p.half ? Math.round(amount / 2) : amount;
    members[p.member]!.paidTotal += p.amount;
  }

  // A few in-app notifications so the bell has something to show.
  const overdueByGroup = groups.map((group, gi) =>
    members.filter((m) => m.group === gi && memberDues(group, m.paidTotal, today).overdueAmount > 0).length,
  );
  const notifications = groups
    .map((group, gi) => ({ group, gi, count: overdueByGroup[gi]! }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map(({ group, gi, count }) => ({
      group: gi,
      subject: `${group.name}: ${count} ${count === 1 ? "member has" : "members have"} not paid`,
      dedupeKey: `${today}|${gi}|digest`,
    }));

  return { groups, customers, members, payments, auctions, notifications };
}

/** Creates the owner and collector logins from seedLogins(). */
export async function seedUsers(db: Driver) {
  const logins = seedLogins();
  const createdAt = new Date().toISOString();
  return db.create(T.users, [
    {
      [UserF.name]: logins.owner.name,
      [UserF.email]: logins.owner.email,
      [UserF.passwordHash]: await bcrypt.hash(logins.owner.password, 10),
      [UserF.role]: "Owner",
      [UserF.active]: true,
      [UserF.notifyByEmail]: true,
      [UserF.createdAt]: createdAt,
    },
    {
      [UserF.name]: logins.collector.name,
      [UserF.email]: logins.collector.email,
      [UserF.passwordHash]: await bcrypt.hash(logins.collector.password, 10),
      [UserF.role]: "Collector",
      [UserF.active]: true,
      [UserF.notifyByEmail]: false,
      [UserF.createdAt]: createdAt,
    },
  ]);
}

export async function seedDatabase(
  db: Driver,
  { today = todayISO(), log = () => {} }: { today?: string; log?: (message: string) => void } = {},
) {
  const plan = buildSeedPlan(today);
  const createdAt = new Date().toISOString();

  log("Users…");
  const [owner, collector] = await seedUsers(db);

  log("Groups…");
  const groups = await db.create(
    T.groups,
    plan.groups.map((g) => ({
      [GroupF.name]: g.name,
      [GroupF.chitValue]: g.chitValue,
      [GroupF.memberLimit]: g.memberLimit,
      [GroupF.durationMonths]: g.durationMonths,
      [GroupF.monthlyInstallment]: g.monthlyInstallment,
      [GroupF.startDate]: g.startDate,
      [GroupF.dueDay]: g.dueDay,
      [GroupF.graceDays]: g.graceDays,
      [GroupF.status]: "Active",
      [GroupF.createdAt]: createdAt,
      [GroupF.commissionPercent]: g.commissionPercent,
      [GroupF.dividends]: Object.keys(g.dividends).length ? JSON.stringify(g.dividends) : null,
    })),
  );

  log("Customers…");
  const customers = await db.create(
    T.customers,
    plan.customers.map((c) => ({
      [CustomerF.name]: c.name,
      [CustomerF.phone]: c.phone,
      [CustomerF.email]: c.email,
      [CustomerF.area]: c.area,
      [CustomerF.nominee]: c.nominee,
      [CustomerF.createdAt]: createdAt,
    })),
  );

  log("Memberships…");
  const memberships = await db.create(
    T.memberships,
    plan.members.map((m) => {
      const customerId = customers[m.customer]!.id;
      const groupId = groups[m.group]!.id;
      return {
        [MembershipF.key]: `${customerId}:${groupId}`,
        [MembershipF.customer]: [customerId],
        [MembershipF.group]: [groupId],
        [MembershipF.customerId]: customerId,
        [MembershipF.groupId]: groupId,
        [MembershipF.ticketNo]: m.ticketNo,
        [MembershipF.joinedOn]: plan.groups[m.group]!.startDate,
        [MembershipF.hasWonAuction]: m.hasWon,
        [MembershipF.paidTotal]: m.paidTotal,
      };
    }),
  );

  log(`Payments (${plan.payments.length})…`);
  await db.create(
    T.payments,
    plan.payments.map((p, i) => {
      const member = plan.members[p.member]!;
      const recorder = p.byCollector ? collector! : owner!;
      return {
        [PaymentF.receiptNo]: `R${p.paidOn.slice(2).replace(/-/g, "")}-${String(i + 1).padStart(4, "0")}`,
        [PaymentF.membership]: [memberships[p.member]!.id],
        [PaymentF.membershipId]: memberships[p.member]!.id,
        [PaymentF.groupId]: groups[member.group]!.id,
        [PaymentF.customerId]: customers[member.customer]!.id,
        [PaymentF.monthNo]: p.monthNo,
        [PaymentF.amount]: p.amount,
        [PaymentF.paidOn]: p.paidOn,
        [PaymentF.mode]: p.mode,
        [PaymentF.reference]: p.reference,
        [PaymentF.recordedBy]: [recorder.id],
        [PaymentF.recordedById]: recorder.id,
        [PaymentF.createdAt]: `${p.paidOn}T10:00:00.000Z`,
      };
    }),
  );

  log("Auctions…");
  await db.create(
    T.auctions,
    plan.auctions.map((a) => ({
      [AuctionF.label]: `${plan.groups[a.group]!.name} · Month ${a.monthNo}`,
      [AuctionF.group]: [groups[a.group]!.id],
      [AuctionF.groupId]: groups[a.group]!.id,
      [AuctionF.monthNo]: a.monthNo,
      [AuctionF.winner]: [memberships[a.winner]!.id],
      [AuctionF.winnerMembershipId]: memberships[a.winner]!.id,
      [AuctionF.bidDiscount]: a.bidDiscount,
      [AuctionF.prizeAmountPaid]: a.prizeAmountPaid,
      [AuctionF.auctionDate]: a.auctionDate,
      [AuctionF.enteredBy]: [owner!.id],
      [AuctionF.enteredById]: owner!.id,
      [AuctionF.commission]: a.commission,
      [AuctionF.dividend]: a.dividend,
    })),
  );

  log("Notifications…");
  await db.create(
    T.notifications,
    plan.notifications.map((n) => ({
      [NotificationF.subject]: n.subject,
      [NotificationF.type]: "OwnerDigest",
      [NotificationF.groupId]: groups[n.group]!.id,
      [NotificationF.dedupeKey]: n.dedupeKey,
      [NotificationF.sentAt]: createdAt,
      // Demo alerts: shown in the app, never actually emailed.
      [NotificationF.status]: "Skipped",
      [NotificationF.read]: false,
      [NotificationF.detail]: "Demo data (no email was sent)",
    })),
  );

  return {
    users: 2,
    groups: groups.length,
    customers: customers.length,
    memberships: memberships.length,
    payments: plan.payments.length,
    auctions: plan.auctions.length,
    notifications: plan.notifications.length,
  };
}
