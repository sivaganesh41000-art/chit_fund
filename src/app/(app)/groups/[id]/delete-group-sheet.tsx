"use client";

import { Loader2, Trash2, TriangleAlert } from "lucide-react";
import { useState, useTransition } from "react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { formatINR } from "@/lib/format";
import { deleteGroupAction } from "../actions";

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** Trash icon on the group header. Deleting needs the group's name typed in, since it wipes payments. */
export function DeleteGroupSheet({
  groupId,
  groupName,
  memberCount,
  collected,
  auctionCount,
}: {
  groupId: string;
  groupName: string;
  memberCount: number;
  collected: number;
  auctionCount: number;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();
  const matches = typed.trim().toLowerCase() === groupName.trim().toLowerCase();

  const remove = () =>
    startDelete(async () => {
      const r = await deleteGroupAction(groupId, typed);
      if (r && !r.ok) setError(r.error);
    });

  const losing = [
    plural(memberCount, "member"),
    collected > 0 ? `${formatINR(collected)} of payments` : "no payments",
    plural(auctionCount, "auction result"),
  ];

  return (
    <BottomSheet
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setTyped("");
          setError(null);
        }
      }}
      title="Delete group"
      description={groupName}
      trigger={
        <Button size="sm" variant="glass" aria-label="Delete group" className="border-white/30 bg-white/15 px-3 text-white hover:bg-white/25">
          <Trash2 className="h-4 w-4" />
        </Button>
      }
    >
      <div className="space-y-4 pt-2">
        <div className="flex gap-3 rounded-2xl border border-overdue/30 bg-overdue-bg p-3 text-sm">
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-overdue" />
          <div className="space-y-1">
            <p className="font-bold text-overdue">This can&apos;t be undone</p>
            <p className="text-muted">
              Deleting removes the group with its {losing.join(", ")}. Receipts and reports for it will be gone. Customers stay in the app.
            </p>
            <p className="text-muted">If the chit has simply finished, mark it Completed in Edit instead.</p>
          </div>
        </div>

        <Field label={`Type "${groupName}" to confirm`} htmlFor="delete-group-name" error={error ?? undefined}>
          <Input
            id="delete-group-name"
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
              setError(null);
            }}
            placeholder={groupName}
            autoComplete="off"
            autoCapitalize="none"
          />
        </Field>

        <Button type="button" variant="danger" size="lg" className="w-full" disabled={!matches || deleting} onClick={remove}>
          {deleting ? <Loader2 className="h-5 w-5 animate-spin" /> : <Trash2 className="h-5 w-5" />}
          Delete group forever
        </Button>
      </div>
    </BottomSheet>
  );
}
