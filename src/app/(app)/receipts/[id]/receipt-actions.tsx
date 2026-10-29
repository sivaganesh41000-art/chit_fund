"use client";

import { Loader2, Printer, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { ShareReceiptButton, WhatsAppReceiptLink } from "@/components/features/share-receipt";
import { Button } from "@/components/ui/button";
import type { ReceiptData } from "@/lib/receipt";
import { deletePaymentAction } from "../../payments/actions";

export function ReceiptActions({ receipt, canDelete }: { receipt: ReceiptData; canDelete: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const remove = () =>
    startTransition(async () => {
      const result = await deletePaymentAction(receipt.paymentId);
      if (result && !result.ok) setError(result.error);
    });

  return (
    <div className="grid gap-2 print:hidden">
      <ShareReceiptButton receipt={receipt} className="w-full" />
      {receipt.customerPhone && <WhatsAppReceiptLink receipt={receipt} className="w-full" />}
      <Button variant="glass" size="lg" onClick={() => window.print()}>
        <Printer className="h-5 w-5" /> Print / save as PDF
      </Button>

      {canDelete && (
        <div className="mt-4 space-y-2 rounded-3xl border border-line p-4">
          <p className="text-sm font-bold">Wrong entry?</p>
          <p className="text-xs text-muted">Deleting removes {receipt.customerName}&apos;s payment and adds it back to what they owe.</p>
          {error && <p className="text-xs font-semibold text-overdue">{error}</p>}
          <Button variant={confirm ? "danger" : "glass"} size="lg" className="w-full" disabled={pending} onClick={() => (confirm ? remove() : setConfirm(true))}>
            {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Trash2 className="h-5 w-5" />}
            {confirm ? "Tap again to delete this payment" : "Delete payment"}
          </Button>
        </div>
      )}
    </div>
  );
}
