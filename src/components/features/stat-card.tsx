import type { LucideIcon } from "lucide-react";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const tones = {
  indigo: "from-indigo-500 to-violet-500 shadow-indigo-500/30",
  emerald: "from-emerald-500 to-teal-500 shadow-emerald-500/30",
  rose: "from-rose-500 to-pink-500 shadow-rose-500/30",
  amber: "from-amber-500 to-orange-500 shadow-amber-500/30",
};

export function StatCard({
  label,
  value,
  format = "number",
  icon: Icon,
  tone,
  hint,
}: {
  label: string;
  value: number;
  format?: "number" | "inr" | "inrCompact";
  icon: LucideIcon;
  tone: keyof typeof tones;
  hint?: string;
}) {
  return (
    <Card className="flex flex-col gap-3 p-4">
      <span
        className={cn(
          "grid h-10 w-10 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-lg",
          tones[tone],
        )}
      >
        <Icon className="h-5 w-5" />
      </span>
      <div>
        <AnimatedNumber value={value} format={format} className="block text-2xl font-extrabold tracking-tight" />
        <p className="text-xs font-medium text-muted">{label}</p>
        {hint && <p className="mt-1 text-[11px] font-semibold text-overdue">{hint}</p>}
      </div>
    </Card>
  );
}
