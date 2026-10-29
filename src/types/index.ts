/**
 * paid: nothing outstanding · due: latest installment unpaid but still within grace ·
 * partial: latest installment part-paid, within grace · overdue: grace period over ·
 * upcoming: nothing due yet.
 */
export type PaymentStatus = "paid" | "due" | "partial" | "overdue" | "upcoming";

export interface DashboardStats {
  activeGroups: number;
  totalCustomers: number;
  monthCollected: number;
  monthExpected: number;
  totalOverdue: number;
  defaulters: number;
}

export interface GroupSummary {
  id: string;
  name: string;
  chitValue: number;
  memberCount: number;
  memberLimit: number;
  currentMonth: number;
  durationMonths: number;
  /** 0–100, share of this month's installments already collected */
  collectionPercent: number;
  overdueCount: number;
  overdueAmount: number;
  lastWinner?: string;
  status: "Active" | "Completed";
  startDate: string;
  monthlyInstallment: number;
}

export interface PendingDue {
  /** Membership id */
  id: string;
  customerId: string;
  groupId: string;
  customerName: string;
  phone: string;
  groupName: string;
  ticketNo: number;
  amount: number;
  status: Extract<PaymentStatus, "due" | "partial" | "overdue">;
  daysOverdue: number;
}
