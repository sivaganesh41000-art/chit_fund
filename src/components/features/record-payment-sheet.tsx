"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Banknote, Check, CircleCheckBig, Landmark, Loader2, Receipt, Smartphone } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { recordPaymentAction } from "@/app/(app)/payments/actions";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, Input, inputClass } from "@/components/ui/input";
import { RupeeInput } from "@/components/ui/rupee-input";
import { monthOptions, paymentDefaults, type PaymentTarget } from "@/lib/collect";
import { amountForMonth } from "@/lib/dues";
import { formatINR } from "@/lib/format";
import type { ReceiptData } from "@/lib/receipt";
import { PAYMENT_MODES, type PaymentMode } from "@/lib/rules";
import { cn } from "@/lib/utils";
import { ReceiptCard } from "./receipt-card";
import { ShareReceiptButton, WhatsAppReceiptLink } from "./share-receipt";

const MODE_ICONS: Record<PaymentMode, typeof Banknote> = { Cash: Banknote, UPI: Smartphone, Bank: Landmark };

/**
 * Record a payment for one member. Pre-fills the oldest unpaid month and the amount
 * that clears it; supports part-payments. After saving, shows the receipt to share.
 */
export function RecordPaymentSheet({
  target,
  onClose,
  today,
}: {
  target: PaymentTarget | null;
  onClose: () => void;
  today: string;
}) {
  const defaults = useMemo(() => (target ? paymentDefaults(target, today) : null), [target, today]);
  const months = useMemo(() => (target ? monthOptions(target.schedule) : []), [target]);
  const [month, setMonth] = useState(1);
  const [amount, setAmount] = useState<number | null>(null);
  const [mode, setMode] = useState<PaymentMode>("Cash");
  const [reference, setReference] = useState("");
  const [paidOn, setPaidOn] = useState(today);
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [pending, startTransition] = useTransition();

  // Fresh form every time the sheet opens for someone. Keyed on the membership, not the
  // object: saving revalidates the page, which hands us a new `target` for the same member,
  // and resetting then would wipe the receipt and invite a second, duplicate payment.
  const openFor = target?.membershipId ?? null;
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (openFor !== openedFor) {
    setOpenedFor(openFor);
    if (target && defaults) {
      setMonth(defaults.month ?? target.schedule.durationMonths);
      // What clears the oldest unpaid month (an advance if it isn't due yet).
      setAmount(defaults.month ? defaults.monthRemainder : null);
      setMode("Cash");
      setReference("");
      setPaidOn(today);
      setError(null);
      setReceipt(null);
    }
  }

  const save = () =>
    startTransition(async () => {
      if (!target) return;
      setError(null);
      const result = await recordPaymentAction({
        membershipId: target.membershipId,
        monthNo: month,
        amount: amount ?? 0,
        paidOn,
        mode,
        reference: mode === "Cash" ? undefined : reference,
      });
      if (result.ok) setReceipt(result.receipt);
      else setError({ message: result.error, field: result.field });
    });

  const quick = defaults
    ? [
        defaults.month && defaults.monthRemainder > 0 && { label: `Month ${defaults.month}`, value: defaults.monthRemainder },
        defaults.outstanding > (defaults.monthRemainder || 0) && { label: "All due", value: defaults.outstanding },
      ].filter(Boolean) as { label: string; value: number }[]
    : [];

  return (
    <BottomSheet
      open={!!target}
      onOpenChange={(open) => !open && onClose()}
      title={receipt ? "Payment saved" : "Record payment"}
      description={target ? `${target.customerName} · ${target.groupName} · Ticket #${target.ticketNo}` : undefined}
    >
      <AnimatePresence mode="wait" initial={false}>
        {receipt ? (
          <motion.div key="done" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-4 pt-2">
            <div className="flex flex-col items-center text-center">
              <motion.span
                initial={{ scale: 0.4, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 300, damping: 14 }}
                className="grid h-20 w-20 place-items-center rounded-full bg-paid text-white shadow-xl shadow-emerald-500/40"
              >
                <Check className="h-10 w-10" strokeWidth={3} />
              </motion.span>
              <p className="tabular mt-3 text-3xl font-extrabold tracking-tight">{formatINR(receipt.amount)} received</p>
              <p className="text-sm text-muted">Receipt {receipt.receiptNo}</p>
            </div>
            <ReceiptCard receipt={receipt} />
            <div className="grid gap-2">
              <ShareReceiptButton receipt={receipt} className="w-full" />
              {receipt.customerPhone && <WhatsAppReceiptLink receipt={receipt} className="w-full" />}
              <div className="grid grid-cols-2 gap-2">
                <Link href={`/receipts/${receipt.paymentId}`} className={buttonVariants({ variant: "glass", size: "lg" })}>
                  <Receipt className="h-5 w-5" /> Open
                </Link>
                <Button variant="glass" size="lg" onClick={onClose}>
                  Done
                </Button>
              </div>
            </div>
          </motion.div>
        ) : target && defaults ? (
          <motion.div key="form" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4 pt-2">
            {defaults.month === null ? (
              <div className="flex flex-col items-center py-8 text-center">
                <CircleCheckBig className="h-12 w-12 text-paid" />
                <p className="mt-3 font-bold">Every installment is paid</p>
                <p className="text-sm text-muted">Nothing left to collect for this chit.</p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className={cn("rounded-2xl px-3 py-2", defaults.outstanding > 0 ? "bg-overdue-bg" : "bg-paid-bg")}>
                    <p className="text-[11px] font-semibold text-muted">Due now</p>
                    <p className={cn("tabular text-lg font-extrabold", defaults.outstanding > 0 ? "text-overdue" : "text-paid")}>
                      {formatINR(defaults.outstanding)}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-fg/[0.05] px-3 py-2">
                    <p className="text-[11px] font-semibold text-muted">Month {month} installment</p>
                    <p className="tabular text-lg font-extrabold">{formatINR(amountForMonth(target.schedule, month))}</p>
                  </div>
                </div>

                <Field label="Amount" htmlFor="pay-amount" error={error?.field === "amount" ? error.message : undefined}>
                  <RupeeInput id="pay-amount" value={amount} onChange={setAmount} className="h-14 text-2xl" aria-invalid={error?.field === "amount"} />
                </Field>
                {quick.length > 0 && (
                  <div className="-mt-2 flex flex-wrap gap-2">
                    {quick.map((q) => (
                      <button
                        key={q.label}
                        type="button"
                        onClick={() => setAmount(q.value)}
                        className={cn(
                          "rounded-full border px-3 py-1.5 text-xs font-bold transition",
                          amount === q.value ? "border-transparent bg-brand text-white" : "border-line text-muted hover:text-fg",
                        )}
                      >
                        {q.label} · {formatINR(q.value)}
                      </button>
                    ))}
                  </div>
                )}

                <div className="space-y-1.5">
                  <p className="px-1 text-sm font-semibold">Paid by</p>
                  <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Payment mode">
                    {PAYMENT_MODES.map((m) => {
                      const Icon = MODE_ICONS[m];
                      return (
                        <button
                          key={m}
                          type="button"
                          role="radio"
                          aria-checked={mode === m}
                          onClick={() => setMode(m)}
                          className={cn(
                            "flex flex-col items-center gap-1 rounded-2xl border py-2.5 text-xs font-bold transition",
                            mode === m ? "border-brand-2/70 bg-brand-2/10 text-fg" : "border-line text-muted",
                          )}
                        >
                          <Icon className="h-5 w-5" /> {m}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {mode !== "Cash" && (
                  <Field label={mode === "UPI" ? "UPI reference (optional)" : "Transaction reference (optional)"} htmlFor="pay-ref">
                    <Input id="pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. 4321 8765 1234" autoComplete="off" />
                  </Field>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <Field label="For month" htmlFor="pay-month" error={error?.field === "monthNo" ? error.message : undefined}>
                    <select id="pay-month" value={month} onChange={(e) => setMonth(Number(e.target.value))} className={cn(inputClass, "px-3 [&>option]:bg-elev")}>
                      {months.map((m) => (
                        <option key={m.no} value={m.no}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Paid on" htmlFor="pay-date" error={error?.field === "paidOn" ? error.message : undefined}>
                    <input
                      id="pay-date"
                      type="date"
                      value={paidOn}
                      max={today}
                      onChange={(e) => setPaidOn(e.target.value)}
                      className={cn(inputClass, "px-3 [color-scheme:light] dark:[color-scheme:dark]")}
                    />
                  </Field>
                </div>
                <p className="-mt-2 px-1 text-[11px] text-muted">Payments always count toward the oldest unpaid month first.</p>

                {error && !error.field && <p className="rounded-2xl bg-overdue-bg px-3 py-2 text-sm font-semibold text-overdue">{error.message}</p>}

                <Button size="lg" className="w-full" onClick={save} disabled={pending || !amount}>
                  {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" />}
                  {amount ? `Save ${formatINR(amount)} payment` : "Enter the amount"}
                </Button>
              </>
            )}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </BottomSheet>
  );
}
