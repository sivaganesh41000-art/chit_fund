"use client";

import { motion } from "framer-motion";
import { Moon, Smartphone, Sun, type LucideIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const OPTIONS: { value: string; label: string; icon: LucideIcon }[] = [
  { value: "dark", label: "Dark", icon: Moon },
  { value: "light", label: "Light", icon: Sun },
  { value: "system", label: "Auto", icon: Smartphone },
];

/** Dark (default) / Light / Auto (follows the phone). Saved on this device. */
export function ThemePicker() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const current = mounted ? (theme ?? "dark") : "dark";

  return (
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-1 rounded-2xl bg-fg/[0.05] p-1">
      {OPTIONS.map(({ value, label, icon: Icon }) => {
        const active = current === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setTheme(value)}
            className="relative flex h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {active && <motion.span layoutId="theme-pill" className="absolute inset-0 rounded-xl bg-brand shadow-md shadow-violet-500/30" transition={{ type: "spring", stiffness: 500, damping: 35 }} />}
            <Icon className={cn("relative h-4 w-4", active ? "text-on-brand" : "text-muted")} />
            <span className={cn("relative", active ? "text-on-brand" : "text-muted")}>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
