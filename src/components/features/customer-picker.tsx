"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Check, Loader2, MapPin, Phone, Search, UserPlus, UserRound, X } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { quickCreateCustomerAction } from "@/app/(app)/groups/actions";
import { Button } from "@/components/ui/button";
import { Field, Input, inputClass } from "@/components/ui/input";
import { formatPhone } from "@/lib/format";
import type { CustomerOption } from "@/lib/services/groups";
import { cn } from "@/lib/utils";
import { UserAvatar } from "./user-avatar";

const SHOWN = 60;

/**
 * Pick customers for a group: search by name or phone, see which groups each person is
 * already in, and add a brand-new customer inline. Order of picking = ticket order.
 */
export function CustomerPicker({
  options,
  selected,
  onChange,
  max,
  excludeIds = [],
  canCreate,
  onCreated,
}: {
  options: CustomerOption[];
  selected: string[];
  /** A state setter: updates are applied to the latest selection, so fast taps never drop a pick. */
  onChange: React.Dispatch<React.SetStateAction<string[]>>;
  max: number;
  /** Customers already in the group: hidden from the list. */
  excludeIds?: string[];
  canCreate: boolean;
  onCreated: (customer: CustomerOption) => void;
}) {
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const byId = useMemo(() => new Map(options.map((o) => [o.id, o])), [options]);
  const full = selected.length >= max;

  const matches = useMemo(() => {
    const excluded = new Set(excludeIds);
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    return options.filter(
      (o) =>
        !excluded.has(o.id) &&
        (!q || o.name.toLowerCase().includes(q) || (digits.length >= 3 && o.phone.includes(digits))),
    );
  }, [options, excludeIds, query]);

  const toggle = (id: string) =>
    onChange((prev) => (prev.includes(id) ? prev.filter((s) => s !== id) : prev.length >= max ? prev : [...prev, id]));

  return (
    <div className="space-y-3">
      {/* Selected people, in ticket order */}
      {selected.length > 0 && (
        <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          <AnimatePresence initial={false}>
            {selected.map((id, i) => (
              <motion.button
                key={id}
                type="button"
                layout
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                onClick={() => toggle(id)}
                className="flex shrink-0 items-center gap-1.5 rounded-full bg-brand-2/15 py-1 pl-1 pr-2.5 text-xs font-semibold text-fg"
                aria-label={`Remove ${byId.get(id)?.name}`}
              >
                <span className="grid h-6 min-w-6 place-items-center rounded-full bg-brand px-1 text-[10px] font-bold text-white">#{i + 1}</span>
                <span className="max-w-28 truncate">{byId.get(id)?.name}</span>
                <X className="h-3.5 w-3.5 text-muted" />
              </motion.button>
            ))}
          </AnimatePresence>
        </div>
      )}

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name or phone"
            aria-label="Search customers"
            className={cn(inputClass, "pl-11")}
          />
        </div>
        {canCreate && (
          <Button type="button" variant={creating ? "glass" : "brand"} size="icon" className="h-12 w-12" onClick={() => setCreating((v) => !v)} aria-label="New customer" aria-expanded={creating}>
            {creating ? <X className="h-5 w-5" /> : <UserPlus className="h-5 w-5" />}
          </Button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {creating && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <QuickCustomerForm
              defaultName={/\d/.test(query) ? "" : query}
              disabled={full}
              onCreated={(c) => {
                onCreated(c);
                onChange((prev) => (prev.length >= max ? prev : [...prev, c.id]));
                setCreating(false);
                setQuery("");
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <ul className="divide-y divide-line overflow-hidden rounded-3xl border border-line">
        {matches.slice(0, SHOWN).map((o) => {
          const index = selected.indexOf(o.id);
          const isSelected = index >= 0;
          const blocked = !isSelected && full;
          return (
            <li key={o.id}>
              <button
                type="button"
                onClick={() => toggle(o.id)}
                disabled={blocked}
                aria-pressed={isSelected}
                className={cn(
                  "flex w-full items-center gap-3 px-3 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  isSelected ? "bg-brand-2/10" : "hover:bg-fg/[0.04]",
                  blocked && "opacity-45",
                )}
              >
                <UserAvatar name={o.name} className="h-10 w-10 rounded-xl text-xs" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{o.name}</span>
                  <span className="block truncate text-xs text-muted">
                    {formatPhone(o.phone)}
                    {o.area && ` · ${o.area}`}
                  </span>
                  {o.groups.length > 0 && (
                    <span className="mt-1 flex flex-wrap gap-1">
                      {o.groups.map((g) => (
                        <span key={g.id} className="rounded-md bg-fg/[0.06] px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                          {g.name}
                        </span>
                      ))}
                    </span>
                  )}
                </span>
                <span
                  className={cn(
                    "grid h-7 min-w-7 shrink-0 place-items-center rounded-full border-2 px-1 text-[10px] font-bold transition",
                    isSelected ? "border-transparent bg-brand text-white" : "border-line",
                  )}
                  aria-hidden
                >
                  {isSelected ? `#${index + 1}` : <Check className="h-3.5 w-3.5 opacity-0" />}
                </span>
              </button>
            </li>
          );
        })}
        {matches.length === 0 && (
          <li className="px-4 py-8 text-center text-sm text-muted">
            No customers match “{query}”.{canCreate && " Tap the + button to add them."}
          </li>
        )}
      </ul>
      {matches.length > SHOWN && (
        <p className="px-1 text-center text-xs text-muted">
          Showing {SHOWN} of {matches.length}. Type a name or phone number to narrow it down.
        </p>
      )}
    </div>
  );
}

function QuickCustomerForm({
  defaultName,
  disabled,
  onCreated,
}: {
  defaultName: string;
  disabled: boolean;
  onCreated: (customer: CustomerOption) => void;
}) {
  const [name, setName] = useState(defaultName);
  const [phone, setPhone] = useState("");
  const [area, setArea] = useState("");
  const [error, setError] = useState<{ field?: string; message: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = () =>
    startTransition(async () => {
      const result = await quickCreateCustomerAction({ name, phone, area });
      if (result.ok) onCreated(result.customer);
      else setError({ field: result.field, message: result.error });
    });

  return (
    <div className="space-y-3 rounded-3xl border border-brand-2/30 bg-brand-2/[0.06] p-4">
      <p className="text-sm font-bold">New customer</p>
      <Field label="Name" htmlFor="qc-name" error={error?.field === "name" ? error.message : undefined}>
        <Input id="qc-name" value={name} onChange={(e) => setName(e.target.value)} icon={UserRound} placeholder="Full name" autoComplete="off" />
      </Field>
      <Field label="Mobile number" htmlFor="qc-phone" error={error?.field === "phone" ? error.message : undefined}>
        <Input id="qc-phone" value={phone} onChange={(e) => setPhone(e.target.value)} icon={Phone} inputMode="tel" placeholder="98765 43210" autoComplete="off" />
      </Field>
      <Field label="Area" htmlFor="qc-area" hint="Optional — helps tell apart people with the same name">
        <Input id="qc-area" value={area} onChange={(e) => setArea(e.target.value)} icon={MapPin} placeholder="e.g. Tambaram" autoComplete="off" />
      </Field>
      {error && !error.field && <p className="text-xs font-semibold text-overdue">{error.message}</p>}
      <Button type="button" className="w-full" onClick={submit} disabled={pending || disabled || !name.trim() || !phone.trim()}>
        {pending && <Loader2 className="h-4 w-4 animate-spin" />}
        {disabled ? "Group is full" : "Save and add to group"}
      </Button>
    </div>
  );
}
