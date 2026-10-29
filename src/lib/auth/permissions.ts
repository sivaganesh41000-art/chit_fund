import type { Role } from "@/lib/rules";

/**
 * What each role may do. The server checks these on every action (requirePermission);
 * the UI uses the same table only to hide buttons people can't use.
 */
export type Permission =
  | "groups.manage" // create groups, change group settings
  | "customers.manage" // add/edit customers, add members to groups
  | "payments.record"
  | "payments.delete"
  | "auctions.manage"
  | "users.manage"
  | "reports.view"
  | "settings.manage";

const MATRIX: Record<Permission, readonly Role[]> = {
  "groups.manage": ["Owner"],
  "customers.manage": ["Owner"],
  "payments.record": ["Owner", "Collector"],
  "payments.delete": ["Owner"],
  "auctions.manage": ["Owner"],
  "users.manage": ["Owner"],
  "reports.view": ["Owner"],
  "settings.manage": ["Owner"],
};

export function can(role: Role, permission: Permission) {
  return MATRIX[permission].includes(role);
}

export const ROLE_INFO: Record<Role, { label: string; description: string }> = {
  Owner: { label: "Owner", description: "Full access: groups, customers, auctions, reports and users" },
  Collector: { label: "Collector", description: "Can view groups and customers, search, and record payments" },
};

export class ForbiddenError extends Error {
  constructor(message = "You don't have permission to do that") {
    super(message);
    this.name = "ForbiddenError";
  }
}
