"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, CalendarDays, Check, Loader2, Sparkles, Type, UsersRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { CustomerPicker } from "@/components/features/customer-picker";
import { UserAvatar } from "@/components/features/user-avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, inputClass } from "@/components/ui/input";
import { NumberStepper } from "@/components/ui/number-stepper";
import { RupeeInput } from "@/components/ui/rupee-input";
import { Switch } from "@/components/ui/switch";
import { dueDateForMonth } from "@/lib/dues";
import { formatDate, formatINR, formatINRCompact, formatMonthYear, ordinal } from "@/lib/format";
import { DEFAULT_COMMISSION_PERCENT, DEFAULT_DUE_DAY, DEFAULT_GRACE_DAYS, MAX_COMMISSION_PERCENT, MAX_MEMBERS, MIN_MEMBERS } from "@/lib/rules";
import type { CustomerOption } from "@/lib/services/groups";
import { cn } from "@/lib/utils";
import { groupInputSchema, type GroupInput } from "@/lib/validation";
import { checkGroupNameAction, createGroupAction } from "../actions";

const STEPS = ["Details", "Members", "Review"] as const;
const CHIT_PRESETS = [1_00_000, 2_00_000, 3_00_000, 5_00_000, 10_00_000, 25_00_000, 50_00_000, 1_00_00_000];

interface Draft {
  name: string;
  chitValue: number | null;
  memberLimit: number;
  durationMonths: number;
  durationMatchesMembers: boolean;
  monthlyInstallment: number | null;
  installmentAuto: boolean;
  startDate: string;
  dueDay: number;
  graceDays: number;
  commissionPercent: number;
}

const autoInstallment = (chit: number | null, members: number) => (chit ? Math.round(chit / members) : null);

export function CreateGroupWizard({ customers: initialCustomers, today }: { customers: CustomerOption[]; today: string }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [draft, setDraft] = useState<Draft>({
    name: "",
    chitValue: 100_000,
    memberLimit: MIN_MEMBERS,
    durationMonths: MIN_MEMBERS,
    durationMatchesMembers: true,
    monthlyInstallment: autoInstallment(100_000, MIN_MEMBERS),
    installmentAuto: true,
    startDate: today,
    dueDay: DEFAULT_DUE_DAY,
    graceDays: DEFAULT_GRACE_DAYS,
    commissionPercent: DEFAULT_COMMISSION_PERCENT,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [customers, setCustomers] = useState(initialCustomers);
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();

  /** Apply a change and keep the linked fields (installment, duration) in step. */
  const update = (patch: Partial<Draft>) =>
    setDraft((d) => {
      const next = { ...d, ...patch };
      if (patch.monthlyInstallment !== undefined) next.installmentAuto = false;
      if (patch.durationMonths !== undefined) next.durationMatchesMembers = patch.durationMonths === next.memberLimit;
      if (next.durationMatchesMembers) next.durationMonths = next.memberLimit;
      if (next.installmentAuto) next.monthlyInstallment = autoInstallment(next.chitValue, next.memberLimit);
      return next;
    });

  const input: GroupInput = {
    name: draft.name,
    chitValue: draft.chitValue ?? 0,
    memberLimit: draft.memberLimit,
    durationMonths: draft.durationMonths,
    monthlyInstallment: draft.monthlyInstallment ?? 0,
    startDate: draft.startDate,
    dueDay: draft.dueDay,
    graceDays: draft.graceDays,
    commissionPercent: draft.commissionPercent,
  };

  const schedule = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.startDate)) return null;
    const s = { ...draft, monthlyInstallment: draft.monthlyInstallment ?? 0 };
    return { firstDue: dueDateForMonth(s, 1), lastDue: dueDateForMonth(s, draft.durationMonths) };
  }, [draft]);

  const go = (to: number) => {
    setDirection(to > step ? 1 : -1);
    setStep(to);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const nextFromDetails = () =>
    startTransition(async () => {
      const parsed = groupInputSchema.safeParse(input);
      if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
        setErrors(fieldErrors);
        return;
      }
      const name = await checkGroupNameAction(draft.name);
      if (name && !name.ok) {
        setErrors({ name: name.error });
        return;
      }
      setErrors({});
      if (selected.length > draft.memberLimit) setSelected(selected.slice(0, draft.memberLimit));
      go(1);
    });

  const create = () =>
    startTransition(async () => {
      const result = await createGroupAction({ group: input, memberIds: selected });
      if (!result.ok) {
        toast.error(result.error);
        if (result.field === "name") {
          setErrors({ name: result.error });
          go(0);
        }
        return;
      }
      if (result.warning) toast.warning(result.warning);
      else toast.success(`${draft.name} created with ${result.added} member${result.added === 1 ? "" : "s"}`);
      router.push(`/groups/${result.groupId}`);
    });

  const selectedOptions = selected.map((id) => customers.find((c) => c.id === id)).filter(Boolean) as CustomerOption[];
  const openPlaces = draft.memberLimit - selected.length;

  return (
    <div className="space-y-5">
      <StepIndicator step={step} />

      <AnimatePresence mode="wait" custom={direction} initial={false}>
        <motion.div
          key={step}
          custom={direction}
          initial={{ opacity: 0, x: direction * 40 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: direction * -40 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-4"
        >
          {step === 0 && (
            <>
              <Card className="space-y-4">
                <Field label="Group name" htmlFor="name" error={errors.name}>
                  <Input
                    id="name"
                    icon={Type}
                    value={draft.name}
                    onChange={(e) => update({ name: e.target.value })}
                    placeholder="e.g. Lakshmi 2L — Group F"
                    autoComplete="off"
                    aria-invalid={!!errors.name}
                  />
                </Field>

                <Field label="Chit value" htmlFor="chitValue" error={errors.chitValue}>
                  <RupeeInput id="chitValue" value={draft.chitValue} onChange={(v) => update({ chitValue: v })} aria-invalid={!!errors.chitValue} className="text-lg" />
                </Field>
                <div className="no-scrollbar -mt-2 flex gap-2 overflow-x-auto">
                  {CHIT_PRESETS.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => update({ chitValue: v })}
                      className={cn(
                        "shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold transition",
                        draft.chitValue === v ? "border-transparent bg-brand text-white" : "border-line text-muted hover:text-fg",
                      )}
                    >
                      {formatINRCompact(v)}
                    </button>
                  ))}
                </div>
              </Card>

              <Card className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold">Members</p>
                  <span className="text-xs text-muted">
                    {MIN_MEMBERS}–{MAX_MEMBERS} people
                  </span>
                </div>
                <NumberStepper label="members" value={draft.memberLimit} min={MIN_MEMBERS} max={MAX_MEMBERS} onChange={(v) => update({ memberLimit: v })} suffix="members" />
                <input
                  type="range"
                  min={MIN_MEMBERS}
                  max={MAX_MEMBERS}
                  value={draft.memberLimit}
                  onChange={(e) => update({ memberLimit: Number(e.target.value) })}
                  aria-label="Members"
                  className="w-full accent-violet-500"
                />
                {errors.memberLimit && <p className="text-xs font-semibold text-overdue">{errors.memberLimit}</p>}
              </Card>

              <Card className="space-y-2">
                <Field label="Monthly installment" htmlFor="installment" error={errors.monthlyInstallment}>
                  <RupeeInput id="installment" value={draft.monthlyInstallment} onChange={(v) => update({ monthlyInstallment: v })} aria-invalid={!!errors.monthlyInstallment} />
                </Field>
                <div className="flex items-center justify-between gap-2 px-1 text-xs text-muted">
                  {draft.installmentAuto ? (
                    <span className="flex items-center gap-1">
                      <Sparkles className="h-3.5 w-3.5 text-brand-2" /> Auto: chit value ÷ members
                    </span>
                  ) : (
                    <button type="button" className="font-semibold text-brand-2" onClick={() => setDraft((d) => ({ ...d, installmentAuto: true, monthlyInstallment: autoInstallment(d.chitValue, d.memberLimit) }))}>
                      Use auto ({formatINR(autoInstallment(draft.chitValue, draft.memberLimit) ?? 0)})
                    </button>
                  )}
                  {draft.monthlyInstallment ? (
                    <span className="tabular">Collect {formatINRCompact(draft.monthlyInstallment * draft.memberLimit)}/month</span>
                  ) : null}
                </div>
              </Card>

              <Card>
                <Field
                  label="Foreman's commission (%)"
                  htmlFor="commission"
                  error={errors.commissionPercent}
                  hint={`${formatINR(Math.round(((draft.chitValue ?? 0) * draft.commissionPercent) / 100))} from each auction's discount; the rest is shared as a dividend`}
                >
                  <Input
                    id="commission"
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    min={0}
                    max={MAX_COMMISSION_PERCENT}
                    value={Number.isNaN(draft.commissionPercent) ? "" : draft.commissionPercent}
                    onChange={(e) => update({ commissionPercent: e.target.valueAsNumber })}
                    aria-invalid={!!errors.commissionPercent}
                  />
                </Field>
              </Card>

              <Card className="space-y-4">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <CalendarDays className="h-4 w-4 text-brand-2" /> Schedule
                </p>
                <Field label="Start date" htmlFor="startDate" error={errors.startDate}>
                  <input id="startDate" type="date" value={draft.startDate} onChange={(e) => update({ startDate: e.target.value })} className={cn(inputClass, "[color-scheme:light] dark:[color-scheme:dark]")} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Due day" htmlFor="dueDay" hint="Of every month">
                    <select id="dueDay" value={draft.dueDay} onChange={(e) => update({ dueDay: Number(e.target.value) })} className={cn(inputClass, "[&>option]:bg-elev")}>
                      {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                        <option key={d} value={d}>
                          {ordinal(d)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <div className="space-y-1.5">
                    <p className="px-1 text-sm font-semibold">Grace days</p>
                    <NumberStepper label="grace days" value={draft.graceDays} min={0} max={30} onChange={(v) => update({ graceDays: v })} className="h-12" />
                  </div>
                </div>
                <div className="rounded-2xl border border-line px-3 py-2">
                  <Switch
                    checked={draft.durationMatchesMembers}
                    onChange={(e) => update({ durationMatchesMembers: e.target.checked })}
                    label={`Run for ${draft.memberLimit} months`}
                    description="One month per member, so everyone gets a turn"
                  />
                  {!draft.durationMatchesMembers && (
                    <div className="mt-2 border-t border-line pt-3">
                      <NumberStepper label="duration" value={draft.durationMonths} min={1} max={120} onChange={(v) => update({ durationMonths: v })} suffix="months" />
                    </div>
                  )}
                </div>
                {schedule && (
                  <p className="rounded-2xl bg-fg/[0.04] px-3 py-2 text-xs text-muted">
                    First installment due <b className="text-fg">{formatDate(schedule.firstDue)}</b> · last due{" "}
                    <b className="text-fg">{formatMonthYear(schedule.lastDue)}</b> · overdue after {draft.graceDays} grace day{draft.graceDays === 1 ? "" : "s"}
                  </p>
                )}
              </Card>
            </>
          )}

          {step === 1 && (
            <>
              <Card className="space-y-3">
                <div className="flex items-end justify-between">
                  <div>
                    <p className="text-sm font-semibold">Pick members</p>
                    <p className="text-xs text-muted">Optional now — you can add members later.</p>
                  </div>
                  <p className="tabular text-right">
                    <span className="text-2xl font-extrabold">{selected.length}</span>
                    <span className="text-sm text-muted">/{draft.memberLimit}</span>
                  </p>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-fg/10">
                  <motion.div className="h-full rounded-full bg-brand" animate={{ width: `${(selected.length / draft.memberLimit) * 100}%` }} />
                </div>
              </Card>
              <CustomerPicker
                options={customers}
                selected={selected}
                onChange={setSelected}
                max={draft.memberLimit}
                canCreate
                onCreated={(c) => setCustomers((list) => [c, ...list])}
              />
            </>
          )}

          {step === 2 && (
            <>
              <section className="relative overflow-hidden rounded-[1.75rem] bg-brand p-5 text-white shadow-xl shadow-violet-600/30">
                <div className="absolute -right-10 -top-12 h-40 w-40 rounded-full border-[16px] border-white/10" aria-hidden />
                <p className="relative text-sm text-white/80">New group</p>
                <p className="relative text-2xl font-extrabold leading-tight tracking-tight">{draft.name}</p>
                <p className="tabular relative mt-3 text-3xl font-extrabold">{formatINR(draft.chitValue ?? 0)}</p>
                <p className="relative text-sm text-white/80">chit value</p>
              </section>
              <Card className="divide-y divide-line p-0">
                {[
                  ["Monthly installment", formatINR(draft.monthlyInstallment ?? 0)],
                  ["Members", `${draft.memberLimit} people`],
                  ["Duration", `${draft.durationMonths} months`],
                  ["Collection per month", formatINR((draft.monthlyInstallment ?? 0) * draft.memberLimit)],
                  ["Foreman's commission", `${draft.commissionPercent}% · ${formatINR(Math.round(((draft.chitValue ?? 0) * draft.commissionPercent) / 100))} per auction`],
                  ["Starts", formatDate(draft.startDate)],
                  ["Due", `${ordinal(draft.dueDay)} of every month`],
                  ["Grace period", `${draft.graceDays} day${draft.graceDays === 1 ? "" : "s"}`],
                  ...(schedule ? [["Last installment", formatMonthYear(schedule.lastDue)]] : []),
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between px-4 py-3 text-sm">
                    <span className="text-muted">{label}</span>
                    <span className="tabular font-bold">{value}</span>
                  </div>
                ))}
              </Card>
              <Card>
                <div className="mb-3 flex items-center justify-between">
                  <p className="flex items-center gap-2 text-sm font-semibold">
                    <UsersRound className="h-4 w-4 text-brand-2" /> Members
                  </p>
                  <span className="tabular text-sm font-bold">
                    {selected.length}/{draft.memberLimit}
                  </span>
                </div>
                {selectedOptions.length === 0 ? (
                  <p className="text-sm text-muted">No members picked yet — add them from the group page.</p>
                ) : (
                  <ul className="space-y-2">
                    {selectedOptions.map((c, i) => (
                      <li key={c.id} className="flex items-center gap-3">
                        <span className="tabular w-8 text-xs font-bold text-muted">#{i + 1}</span>
                        <UserAvatar name={c.name} className="h-8 w-8 rounded-lg text-[11px]" />
                        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{c.name}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {openPlaces > 0 && selected.length > 0 && (
                  <p className="mt-3 rounded-2xl bg-partial-bg px-3 py-2 text-xs font-semibold text-partial">
                    {openPlaces} place{openPlaces === 1 ? "" : "s"} still open — you can fill them later.
                  </p>
                )}
              </Card>
            </>
          )}
        </motion.div>
      </AnimatePresence>

      {/* Action bar sits just above the bottom navigation */}
      <div className="fixed inset-x-0 bottom-[calc(max(env(safe-area-inset-bottom),0.75rem)+80px)] z-30 mx-auto w-full max-w-md px-3">
        <div className="glass-strong flex gap-2 rounded-[1.4rem] p-2 shadow-soft">
          {step > 0 && (
            <Button type="button" variant="glass" size="lg" className="px-4" onClick={() => go(step - 1)} disabled={pending} aria-label="Back">
              <ArrowLeft className="h-5 w-5" />
            </Button>
          )}
          {step === 0 && (
            <Button type="button" size="lg" className="flex-1" onClick={nextFromDetails} disabled={pending}>
              {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
              Next: pick members <ArrowRight className="h-5 w-5" />
            </Button>
          )}
          {step === 1 && (
            <Button type="button" size="lg" className="flex-1" onClick={() => go(2)}>
              {selected.length === 0 ? "Skip for now" : `Review ${selected.length} member${selected.length === 1 ? "" : "s"}`}
              <ArrowRight className="h-5 w-5" />
            </Button>
          )}
          {step === 2 && (
            <Button type="button" size="lg" className="flex-1" onClick={create} disabled={pending}>
              {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" />}
              {pending ? "Creating…" : "Create group"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function StepIndicator({ step }: { step: number }) {
  return (
    <ol className="flex items-center gap-2" aria-label="Steps">
      {STEPS.map((label, i) => {
        const done = i < step;
        const current = i === step;
        return (
          <li key={label} className="flex flex-1 items-center gap-2" aria-current={current ? "step" : undefined}>
            <span
              className={cn(
                "grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold transition-colors",
                done || current ? "bg-brand text-white shadow-md shadow-violet-500/30" : "bg-fg/10 text-muted",
              )}
            >
              {done ? <Check className="h-4 w-4" /> : i + 1}
            </span>
            <span className={cn("text-xs font-bold", current ? "text-fg" : "text-muted")}>{label}</span>
            {i < STEPS.length - 1 && (
              <span className="h-0.5 flex-1 overflow-hidden rounded-full bg-fg/10">
                <motion.span className="block h-full bg-brand" animate={{ width: done ? "100%" : "0%" }} />
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
