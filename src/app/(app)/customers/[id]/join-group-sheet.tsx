"use client";

import { Check, Loader2, Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { formatINR } from "@/lib/format";
import type { JoinableGroup } from "@/lib/services/customers";
import { cn } from "@/lib/utils";
import { joinGroupAction } from "../actions";

/** Add this customer to another group. Groups they're already in are shown but locked. */
export function JoinGroupSheet({ customerId, customerName, groups }: { customerId: string; customerName: string; groups: JoinableGroup[] }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const join = (group: JoinableGroup) => {
    setBusy(group.id);
    setError(null);
    startTransition(async () => {
      const result = await joinGroupAction(customerId, group.id);
      setBusy(null);
      if (result?.ok) {
        toast.success(`${customerName} joined ${group.name} · ${result.message}`);
        setOpen(false);
      } else if (result) {
        setError(result.error);
      }
    });
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        setError(null);
      }}
      title="Add to a group"
      description={`Pick a group for ${customerName}`}
      trigger={
        <Button size="sm" variant="glass">
          <Plus className="h-4 w-4" /> Add to group
        </Button>
      }
    >
      <div className="space-y-3 pt-2">
        {error && <p className="rounded-2xl bg-overdue-bg px-3 py-2 text-sm font-semibold text-overdue">{error}</p>}
        {groups.length === 0 && <p className="py-6 text-center text-sm text-muted">There are no active groups.</p>}
        <ul className="space-y-2">
          {groups.map((g) => {
            const full = g.memberCount >= g.memberLimit;
            const already = g.alreadyTicket !== undefined;
            const disabled = full || already || busy !== null;
            return (
              <li key={g.id}>
                <button
                  type="button"
                  onClick={() => join(g)}
                  disabled={disabled}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-2xl border border-line p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    !disabled && "hover:border-brand-2/50 hover:bg-brand-2/[0.06] active:scale-[0.99]",
                    (full || already) && "opacity-60",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{g.name}</span>
                    <span className="tabular block text-xs text-muted">
                      {g.memberCount}/{g.memberLimit} members · {formatINR(g.monthlyInstallment)}/month
                    </span>
                    <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-fg/10">
                      <span className="block h-full rounded-full bg-brand" style={{ width: `${(g.memberCount / g.memberLimit) * 100}%` }} />
                    </span>
                  </span>
                  {already ? (
                    <span className="flex shrink-0 items-center gap-1 rounded-full bg-paid-bg px-2.5 py-1 text-[11px] font-bold text-paid">
                      <Check className="h-3.5 w-3.5" /> Ticket #{g.alreadyTicket}
                    </span>
                  ) : full ? (
                    <span className="shrink-0 rounded-full bg-fg/10 px-2.5 py-1 text-[11px] font-bold text-muted">Full</span>
                  ) : busy === g.id ? (
                    <Loader2 className="h-5 w-5 shrink-0 animate-spin text-brand-2" />
                  ) : (
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-brand text-white">
                      <Plus className="h-4 w-4" />
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        <p className="text-center text-xs text-muted">A person can be in many groups, but only once in each group.</p>
      </div>
    </BottomSheet>
  );
}
