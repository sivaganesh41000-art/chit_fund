"use client";

import { Loader2, UserMinus } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { removeMembershipAction } from "../actions";

/** Undo a mistaken join. Only rendered for members with no payments and no auction win. */
export function RemoveMembershipButton({
  membershipId,
  customerName,
  groupName,
  ticketNo,
}: {
  membershipId: string;
  customerName: string;
  groupName: string;
  ticketNo: number;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const remove = () =>
    startTransition(async () => {
      const result = await removeMembershipAction(membershipId);
      if (result?.ok) {
        toast.success(`${customerName} removed from ${groupName}`);
        setOpen(false);
      } else if (result) {
        setError(result.error);
      }
    });

  return (
    <BottomSheet
      open={open}
      onOpenChange={setOpen}
      title={`Remove from ${groupName}?`}
      description={`Ticket #${ticketNo} becomes free for someone else.`}
      trigger={
        <button
          type="button"
          className="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-bold text-overdue transition hover:bg-overdue-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <UserMinus className="h-3.5 w-3.5" /> Remove
        </button>
      }
    >
      <div className="space-y-3 pt-2">
        <p className="text-sm text-muted">
          This is allowed only because {customerName} has no payments and hasn&apos;t won an auction in this group.
        </p>
        {error && <p className="rounded-2xl bg-overdue-bg px-3 py-2 text-sm font-semibold text-overdue">{error}</p>}
        <div className="flex gap-2">
          <Button type="button" variant="glass" size="lg" className="flex-1" onClick={() => setOpen(false)}>
            Keep
          </Button>
          <Button type="button" variant="danger" size="lg" className="flex-1" onClick={remove} disabled={pending}>
            {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : <UserMinus className="h-5 w-5" />}
            Remove
          </Button>
        </div>
      </div>
    </BottomSheet>
  );
}
