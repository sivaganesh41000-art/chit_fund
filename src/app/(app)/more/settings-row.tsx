import type { LucideIcon } from "lucide-react";
import { forwardRef } from "react";
import { cn } from "@/lib/utils";

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: LucideIcon;
  tint: string;
  label: string;
  hint?: string;
};

/** A tappable settings row. Rendered as a button so it can open sheets (vaul needs a ref). */
export const SettingsRow = forwardRef<HTMLButtonElement, Props>(function SettingsRow(
  { icon: Icon, tint, label, hint, children, className, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      className={cn(
        "flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left transition hover:bg-fg/[0.04] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
      {...props}
    >
      <RowIcon icon={Icon} tint={tint} />
      <RowText label={label} hint={hint} />
      {children}
    </button>
  );
});

export function RowIcon({ icon: Icon, tint }: { icon: LucideIcon; tint: string }) {
  return (
    <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow-md", tint)}>
      <Icon className="h-5 w-5" />
    </span>
  );
}

export function RowText({ label, hint }: { label: string; hint?: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block text-sm font-bold">{label}</span>
      {hint && <span className="block truncate text-xs text-muted">{hint}</span>}
    </span>
  );
}
