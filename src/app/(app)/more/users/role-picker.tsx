import { Crown, HandCoins } from "lucide-react";
import { ROLE_INFO } from "@/lib/auth/permissions";
import { ROLES, type Role } from "@/lib/rules";
import { cn } from "@/lib/utils";

const icons = { Owner: Crown, Collector: HandCoins } as const;

/** Two radio cards: Owner / Collector, each with what the role can do. */
export function RolePicker({ defaultValue, disabled }: { defaultValue: Role; disabled?: boolean }) {
  return (
    <fieldset className="space-y-1.5" disabled={disabled}>
      <legend className="mb-1.5 px-1 text-sm font-semibold">Role</legend>
      <div className="grid grid-cols-2 gap-2">
        {ROLES.map((role) => {
          const Icon = icons[role];
          return (
            <label key={role} className={cn("relative cursor-pointer", disabled && "cursor-not-allowed opacity-60")}>
              <input type="radio" name="role" value={role} defaultChecked={role === defaultValue} className="peer sr-only" />
              <span className="block h-full rounded-2xl border border-line bg-fg/[0.03] p-3 transition peer-checked:border-brand-2/70 peer-checked:bg-brand-2/10 peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
                <Icon className="mb-1.5 h-5 w-5 text-brand-2" />
                <span className="block text-sm font-bold">{ROLE_INFO[role].label}</span>
                <span className="block text-[11px] leading-snug text-muted">{ROLE_INFO[role].description}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
