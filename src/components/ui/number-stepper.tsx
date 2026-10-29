"use client";

import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

/** −  value  + control with big touch targets; clamps to [min, max]. */
export function NumberStepper({
  value,
  onChange,
  min,
  max,
  label,
  suffix,
  disabled,
  className,
}: {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  label: string;
  suffix?: string;
  disabled?: boolean;
  className?: string;
}) {
  const set = (n: number) => onChange(Math.min(max, Math.max(min, n)));
  const button =
    "grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-fg/[0.06] text-fg transition hover:bg-fg/10 active:scale-95 disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <div className={cn("flex items-center gap-2", className)} role="group" aria-label={label}>
      <button type="button" className={button} onClick={() => set(value - 1)} disabled={disabled || value <= min} aria-label={`Decrease ${label}`}>
        <Minus className="h-5 w-5" />
      </button>
      <output className="tabular min-w-16 flex-1 text-center text-xl font-extrabold" aria-live="polite">
        {value}
        {suffix && <span className="ml-1 text-xs font-semibold text-muted">{suffix}</span>}
      </output>
      <button type="button" className={button} onClick={() => set(value + 1)} disabled={disabled || value >= max} aria-label={`Increase ${label}`}>
        <Plus className="h-5 w-5" />
      </button>
    </div>
  );
}
