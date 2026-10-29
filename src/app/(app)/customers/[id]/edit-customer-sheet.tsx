"use client";

import { Loader2, Pencil, Trash2 } from "lucide-react";
import { useActionState, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { CustomerFields, type CustomerFormValues } from "@/components/features/customer-fields";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { SubmitButton } from "@/components/ui/submit-button";
import type { Customer } from "@/lib/db/types";
import { deleteCustomerAction, updateCustomerAction } from "../actions";

function toValues(c: Customer): CustomerFormValues {
  return { name: c.name, phone: c.phone, email: c.email ?? "", area: c.area ?? "", address: c.address ?? "", nominee: c.nominee ?? "" };
}

export function EditCustomerSheet({ customer, canDelete }: { customer: Customer; canDelete: boolean }) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(() => toValues(customer));
  const [result, action] = useActionState(updateCustomerAction.bind(null, customer.id), null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();

  useEffect(() => {
    if (result?.ok) {
      toast.success(result.message);
      setOpen(false);
    }
  }, [result]);

  const remove = () =>
    startDelete(async () => {
      const r = await deleteCustomerAction(customer.id);
      if (r && !r.ok) setDeleteError(r.error);
    });

  return (
    <BottomSheet
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setValues(toValues(customer));
          setConfirmDelete(false);
          setDeleteError(null);
        }
      }}
      title="Edit customer"
      description={customer.name}
      trigger={
        <Button size="sm" variant="glass" className="border-white/30 bg-white/15 text-white hover:bg-white/25">
          <Pencil className="h-4 w-4" /> Edit
        </Button>
      }
    >
      <form action={action} className="space-y-4 pt-2">
        {result && !result.ok && !result.field && <FormAlert result={result} />}
        <CustomerFields values={values} onChange={setValues} result={result} idPrefix="edit" />
        <SubmitButton size="lg" className="w-full" pendingLabel="Saving…">
          Save changes
        </SubmitButton>
      </form>

      {canDelete && (
        <div className="mt-6 space-y-2 border-t border-line pt-5">
          <p className="text-sm font-bold">Delete customer</p>
          <p className="text-xs text-muted">Only possible because they aren&apos;t in any group and have no payments. This can&apos;t be undone.</p>
          {deleteError && <p className="text-xs font-semibold text-overdue">{deleteError}</p>}
          <Button
            type="button"
            variant={confirmDelete ? "danger" : "glass"}
            size="lg"
            className="w-full"
            disabled={deleting}
            onClick={() => (confirmDelete ? remove() : setConfirmDelete(true))}
          >
            {deleting ? <Loader2 className="h-5 w-5 animate-spin" /> : <Trash2 className="h-5 w-5" />}
            {confirmDelete ? `Tap again to delete ${customer.name}` : "Delete customer"}
          </Button>
        </div>
      )}
    </BottomSheet>
  );
}
