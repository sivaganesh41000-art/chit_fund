"use client";

import { Loader2, UserPlus } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CustomerPicker } from "@/components/features/customer-picker";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import type { CustomerOption } from "@/lib/services/groups";
import { addMembersAction } from "../actions";

export function AddMembersSheet({
  groupId,
  customers: initialCustomers,
  memberCustomerIds,
  openPlaces,
}: {
  groupId: string;
  customers: CustomerOption[];
  memberCustomerIds: string[];
  openPlaces: number;
}) {
  const [open, setOpen] = useState(false);
  const [customers, setCustomers] = useState(initialCustomers);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const save = () =>
    startTransition(async () => {
      const result = await addMembersAction(groupId, selected);
      if (result?.ok) {
        toast.success(result.message);
        setSelected([]);
        setError(null);
        setOpen(false);
      } else if (result) {
        setError(result.error);
      }
    });

  return (
    <BottomSheet
      open={open}
      onOpenChange={setOpen}
      title="Add members"
      description={`${openPlaces} place${openPlaces === 1 ? "" : "s"} open · people already in this group are hidden`}
      trigger={
        <Button size="sm" className="bg-white text-violet-700 shadow-none hover:brightness-95">
          <UserPlus className="h-4 w-4" /> Add members
        </Button>
      }
    >
      <div className="space-y-4 pt-2">
        <CustomerPicker
          options={customers}
          selected={selected}
          onChange={setSelected}
          max={openPlaces}
          excludeIds={memberCustomerIds}
          canCreate
          onCreated={(c) => setCustomers((list) => [c, ...list])}
        />
        {error && <p className="rounded-2xl bg-overdue-bg px-3 py-2 text-sm font-semibold text-overdue">{error}</p>}
        <div className="sticky bottom-0 -mx-5 bg-elev px-5 pb-1 pt-2">
          <Button size="lg" className="w-full" onClick={save} disabled={pending || selected.length === 0}>
            {pending && <Loader2 className="h-5 w-5 animate-spin" />}
            {selected.length === 0 ? "Pick people to add" : `Add ${selected.length} member${selected.length === 1 ? "" : "s"}`}
          </Button>
        </div>
      </div>
    </BottomSheet>
  );
}
