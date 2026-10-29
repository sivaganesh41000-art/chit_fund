import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export const inputClass =
  "h-12 w-full rounded-2xl border border-line bg-fg/[0.04] px-4 text-[15px] text-fg placeholder:text-muted/70 outline-none transition focus:border-brand-2/60 focus:bg-fg/[0.06] focus:ring-4 focus:ring-brand-2/15 aria-[invalid=true]:border-overdue/70 aria-[invalid=true]:ring-overdue/15 disabled:opacity-60";

export function Input({
  className,
  icon: Icon,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { icon?: LucideIcon }) {
  if (!Icon) return <input className={cn(inputClass, className)} {...props} />;
  return (
    <div className="relative">
      <Icon className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" aria-hidden />
      <input className={cn(inputClass, "pl-11", className)} {...props} />
    </div>
  );
}

/** Label + control + hint/error, wired up for screen readers. */
export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block px-1 text-sm font-semibold">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} className="px-1 text-xs font-semibold text-overdue">
          {error}
        </p>
      ) : (
        hint && <p className="px-1 text-xs text-muted">{hint}</p>
      )}
    </div>
  );
}
