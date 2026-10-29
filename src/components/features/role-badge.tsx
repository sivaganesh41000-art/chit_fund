import { Crown, HandCoins } from "lucide-react";
import type { Role } from "@/lib/rules";
import { cn } from "@/lib/utils";

export function RoleBadge({ role, className }: { role: Role; className?: string }) {
  const owner = role === "Owner";
  const Icon = owner ? Crown : HandCoins;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold",
        owner ? "bg-amber-400/15 text-amber-600 dark:text-amber-300" : "bg-teal-400/15 text-teal-700 dark:text-teal-300",
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      {role}
    </span>
  );
}
