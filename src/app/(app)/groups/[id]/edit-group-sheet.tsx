"use client";

import { Loader2, Lock, Pencil } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Field, Input, inputClass } from "@/components/ui/input";
import { NumberStepper } from "@/components/ui/number-stepper";
import { RupeeInput } from "@/components/ui/rupee-input";
import { Switch } from "@/components/ui/switch";
import type { Group } from "@/lib/db/types";
import { formatDate, formatINR, ordinal } from "@/lib/format";
import { MAX_COMMISSION_PERCENT, MAX_MEMBERS, MIN_MEMBERS } from "@/lib/rules";
import { cn } from "@/lib/utils";
import type { GroupInput } from "@/lib/validation";
import { updateGroupAction } from "../actions";

export function EditGroupSheet({ group, memberCount, termsLocked }: { group: Group; memberCount: number; termsLocked: boolean }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(group);
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const set = (patch: Partial<Group>) => setForm((f) => ({ ...f, ...patch }));

  // Fields that show their own error under the input; anything else goes in the banner.
  const inlineError = error?.field === "name" || error?.field === "commissionPercent" || (error?.field === "monthlyInstallment" && !termsLocked);

  const save = () =>
    startTransition(async () => {
      // Send only what changed, so locked fields are never touched by accident.
      const patch: Partial<GroupInput> = {};
      for (const key of [
        "name",
        "memberLimit",
        "dueDay",
        "graceDays",
        "status",
        "chitValue",
        "monthlyInstallment",
        "durationMonths",
        "startDate",
        "commissionPercent",
      ] as const) {
        if (form[key] !== group[key]) (patch as Record<string, unknown>)[key] = form[key];
      }
      if (Object.keys(patch).length === 0) {
        setOpen(false);
        return;
      }
      const result = await updateGroupAction(group.id, patch);
      if (result?.ok) {
        toast.success(result.message);
        setError(null);
        setOpen(false);
      } else if (result) {
        setError({ message: result.error, field: result.field });
      }
    });

  return (
    <BottomSheet
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setForm(group);
          setError(null);
        }
      }}
      title="Edit group"
      description={group.name}
      trigger={
        <Button size="sm" variant="glass" className="border-white/30 bg-white/15 text-white hover:bg-white/25">
          <Pencil className="h-4 w-4" /> Edit
        </Button>
      }
    >
      <div className="space-y-4 pt-2">
        {error && !inlineError && <p className="rounded-2xl bg-overdue-bg px-3 py-2 text-sm font-semibold text-overdue">{error.message}</p>}
        <Field label="Group name" htmlFor="edit-name" error={error?.field === "name" ? error.message : undefined}>
          <Input id="edit-name" value={form.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>

        <div className="space-y-1.5">
          <p className="px-1 text-sm font-semibold">Member limit</p>
          <NumberStepper
            label="member limit"
            value={form.memberLimit}
            min={Math.max(MIN_MEMBERS, memberCount)}
            max={MAX_MEMBERS}
            onChange={(v) => set({ memberLimit: v })}
            suffix="members"
          />
          <p className="px-1 text-xs text-muted">
            {memberCount} joined · can&apos;t go below that or outside {MIN_MEMBERS}–{MAX_MEMBERS}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Due day" htmlFor="edit-due">
            <select id="edit-due" value={form.dueDay} onChange={(e) => set({ dueDay: Number(e.target.value) })} className={cn(inputClass, "[&>option]:bg-elev")}>
              {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  {ordinal(d)}
                </option>
              ))}
            </select>
          </Field>
          <div className="space-y-1.5">
            <p className="px-1 text-sm font-semibold">Grace days</p>
            <NumberStepper label="grace days" value={form.graceDays} min={0} max={30} onChange={(v) => set({ graceDays: v })} />
          </div>
        </div>

        <div className="rounded-2xl border border-line px-3 py-2">
          <Switch
            checked={form.status === "Active"}
            onChange={(e) => set({ status: e.target.checked ? "Active" : "Completed" })}
            label="Group is active"
            description="Turn off when the chit has finished"
          />
        </div>

        <Field
          label="Foreman's commission (%)"
          htmlFor="edit-commission"
          error={error?.field === "commissionPercent" ? error.message : undefined}
          hint={`${formatINR(Math.round((form.chitValue * (form.commissionPercent || 0)) / 100))} per auction. Applies to auctions saved from now on.`}
        >
          <Input
            id="edit-commission"
            type="number"
            inputMode="decimal"
            step="0.5"
            min={0}
            max={MAX_COMMISSION_PERCENT}
            value={Number.isNaN(form.commissionPercent) ? "" : form.commissionPercent}
            onChange={(e) => set({ commissionPercent: e.target.valueAsNumber })}
          />
        </Field>

        <div className="space-y-3 rounded-3xl border border-line p-4">
          <p className="flex items-center gap-2 text-sm font-bold">
            {termsLocked && <Lock className="h-4 w-4 text-muted" />} Money terms
          </p>
          {termsLocked ? (
            <>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <dt className="text-muted">Chit value</dt>
                <dd className="tabular text-right font-semibold">{formatINR(group.chitValue)}</dd>
                <dt className="text-muted">Installment</dt>
                <dd className="tabular text-right font-semibold">{formatINR(group.monthlyInstallment)}</dd>
                <dt className="text-muted">Duration</dt>
                <dd className="text-right font-semibold">{group.durationMonths} months</dd>
                <dt className="text-muted">Start date</dt>
                <dd className="text-right font-semibold">{formatDate(group.startDate)}</dd>
              </dl>
              <p className="text-xs text-muted">Locked because payments have been recorded — changing them would rewrite everyone&apos;s dues.</p>
            </>
          ) : (
            <>
              <Field label="Chit value" htmlFor="edit-chit">
                <RupeeInput id="edit-chit" value={form.chitValue} onChange={(v) => set({ chitValue: v ?? 0 })} />
              </Field>
              <Field label="Monthly installment" htmlFor="edit-installment" error={error?.field === "monthlyInstallment" ? error.message : undefined}>
                <RupeeInput id="edit-installment" value={form.monthlyInstallment} onChange={(v) => set({ monthlyInstallment: v ?? 0 })} />
              </Field>
              <div className="space-y-1.5">
                <p className="px-1 text-sm font-semibold">Duration</p>
                <NumberStepper label="duration" value={form.durationMonths} min={1} max={120} onChange={(v) => set({ durationMonths: v })} suffix="months" />
              </div>
              <Field label="Start date" htmlFor="edit-start">
                <input id="edit-start" type="date" value={form.startDate} onChange={(e) => set({ startDate: e.target.value })} className={cn(inputClass, "[color-scheme:light] dark:[color-scheme:dark]")} />
              </Field>
            </>
          )}
        </div>

        <Button size="lg" className="w-full" onClick={save} disabled={pending}>
          {pending && <Loader2 className="h-5 w-5 animate-spin" />}
          Save changes
        </Button>
      </div>
    </BottomSheet>
  );
}
