"use client";

import { HandCoins } from "lucide-react";
import { useState } from "react";
import { RecordPaymentSheet } from "@/components/features/record-payment-sheet";
import type { PaymentTarget } from "@/lib/collect";

/** "Collect" on a profile's group card: opens the payment sheet for that membership. */
export function CollectButton({ target, today }: { target: PaymentTarget; today: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-1 rounded-full bg-brand px-3 py-1 text-[11px] font-bold text-white shadow-md shadow-violet-500/30 transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <HandCoins className="h-3.5 w-3.5" /> Collect
      </button>
      <RecordPaymentSheet target={open ? target : null} onClose={() => setOpen(false)} today={today} />
    </>
  );
}
