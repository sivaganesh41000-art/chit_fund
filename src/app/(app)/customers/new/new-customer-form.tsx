"use client";

import { UserPlus } from "lucide-react";
import { useActionState, useState } from "react";
import { CustomerFields, emptyCustomer, type NameIndexEntry } from "@/components/features/customer-fields";
import { Card } from "@/components/ui/card";
import { FormAlert } from "@/components/ui/form-alert";
import { SubmitButton } from "@/components/ui/submit-button";
import { createCustomerAction } from "../actions";

export function NewCustomerForm({
  nameIndex,
  prefill,
}: {
  nameIndex: NameIndexEntry[];
  /** From "Add as new customer" on a search with no results. */
  prefill?: { name?: string; phone?: string };
}) {
  const [values, setValues] = useState(() => ({ ...emptyCustomer, name: prefill?.name ?? "", phone: prefill?.phone ?? "" }));
  const [result, action] = useActionState(createCustomerAction, null);

  return (
    <form action={action} className="space-y-4">
      <Card className="space-y-4 p-5">
        {result && !result.ok && !result.field && <FormAlert result={result} />}
        <CustomerFields values={values} onChange={setValues} result={result} nameIndex={nameIndex} idPrefix="new" />
      </Card>
      <SubmitButton size="lg" className="w-full" pendingLabel="Saving…">
        <UserPlus className="h-5 w-5" /> Save customer
      </SubmitButton>
      <p className="text-center text-xs text-muted">Next you can add them to one or more groups from their profile.</p>
    </form>
  );
}
