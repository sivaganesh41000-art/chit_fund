"use client";

import { motion } from "framer-motion";
import { Gavel, HandCoins, LayoutGrid, Plus, UserPlus, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { can, type Permission } from "@/lib/auth/permissions";
import { MAX_MEMBERS, MIN_MEMBERS, type Role } from "@/lib/rules";

const actions: {
  href: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  tint: string;
  permission: Permission;
}[] = [
  { href: "/groups/new", label: "New Group", hint: `${MIN_MEMBERS}–${MAX_MEMBERS} members`, icon: LayoutGrid, tint: "from-indigo-500 to-violet-500", permission: "groups.manage" },
  { href: "/payments", label: "Record Payment", hint: "Cash · UPI · Bank", icon: HandCoins, tint: "from-emerald-500 to-teal-500", permission: "payments.record" },
  { href: "/auctions", label: "Enter Auction", hint: "Pick a group", icon: Gavel, tint: "from-amber-500 to-orange-500", permission: "auctions.manage" },
  { href: "/customers/new", label: "Add Customer", hint: "Name & phone", icon: UserPlus, tint: "from-pink-500 to-rose-500", permission: "customers.manage" },
];

const fabClass =
  "pointer-events-auto ml-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand text-white shadow-xl shadow-pink-500/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg";

/**
 * Floating "+" button above the bottom nav. Shows only the actions the user's role
 * allows; with a single action (collectors) it goes straight there.
 */
export function Fab({ role }: { role: Role }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const allowed = actions.filter((a) => can(role, a.permission));
  // Screens with their own bottom action bar hide the FAB so the two don't overlap.
  if (allowed.length === 0 || pathname === "/groups/new" || pathname === "/customers/new") return null;

  const wrapperClass =
    "pointer-events-none fixed inset-x-0 bottom-[calc(max(env(safe-area-inset-bottom),0.75rem)+80px)] z-40 mx-auto w-full max-w-md px-4 print:hidden";

  if (allowed.length === 1) {
    const only = allowed[0]!;
    return (
      <div className={wrapperClass}>
        <motion.div whileTap={{ scale: 0.9 }} whileHover={{ scale: 1.05 }} className="ml-auto w-fit">
          <Link href={only.href} aria-label={only.label} className={fabClass}>
            <only.icon className="h-6 w-6" strokeWidth={2.25} />
          </Link>
        </motion.div>
      </div>
    );
  }

  return (
    <div className={wrapperClass}>
      <BottomSheet
        open={open}
        onOpenChange={setOpen}
        title="Quick actions"
        description="What would you like to do?"
        trigger={
          <motion.button
            type="button"
            aria-label="Quick actions"
            whileTap={{ scale: 0.9 }}
            whileHover={{ scale: 1.05 }}
            className={fabClass}
          >
            <Plus className="h-7 w-7" strokeWidth={2.5} />
          </motion.button>
        }
      >
        <div className="grid grid-cols-2 gap-3 pt-2">
          {allowed.map(({ href, label, hint, icon: Icon, tint }) => (
            <Link
              key={label}
              href={href}
              onClick={() => setOpen(false)}
              className="rounded-3xl border border-line bg-fg/[0.03] p-4 transition active:scale-[0.97] hover:bg-fg/[0.06]"
            >
              <span className={`mb-3 grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br ${tint} text-white shadow-lg`}>
                <Icon className="h-5 w-5" />
              </span>
              <span className="block text-sm font-bold">{label}</span>
              <span className="block text-xs text-muted">{hint}</span>
            </Link>
          ))}
        </div>
      </BottomSheet>
    </div>
  );
}
