"use client";

import { motion } from "framer-motion";
import { TrendingUp } from "lucide-react";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { formatINR } from "@/lib/format";

/** Big gradient card at the top of the dashboard: this month's collection vs expected. */
export function CollectionHero({ collected, expected }: { collected: number; expected: number }) {
  const percent = expected > 0 ? Math.round((collected / expected) * 100) : 0;

  return (
    <section className="relative overflow-hidden rounded-[1.75rem] bg-brand p-5 text-white shadow-xl shadow-violet-600/30">
      {/* decorative rings */}
      <div className="absolute -right-10 -top-12 h-44 w-44 rounded-full border-[18px] border-white/10" aria-hidden />
      <div className="absolute -bottom-16 right-16 h-36 w-36 rounded-full bg-white/10 blur-xl" aria-hidden />

      <div className="relative">
        <p className="text-sm font-medium text-white/80">This month&apos;s collection</p>
        <AnimatedNumber
          value={collected}
          format="inr"
          className="mt-1 block text-[34px] font-extrabold leading-tight tracking-tight"
        />
        <p className="mt-0.5 text-sm text-white/75">
          of <span className="tabular font-semibold text-white">{formatINR(expected)}</span> expected
        </p>

        <div className="mt-5 h-2.5 overflow-hidden rounded-full bg-white/20">
          <motion.div
            className="h-full rounded-full bg-white"
            initial={{ width: 0 }}
            animate={{ width: `${percent}%` }}
            transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1], delay: 0.15 }}
          />
        </div>
        <div className="mt-2.5 flex items-center justify-between text-xs font-semibold">
          <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1">
            <TrendingUp className="h-3.5 w-3.5" /> {percent}% collected
          </span>
          <span className="tabular text-white/80">{formatINR(expected - collected)} to go</span>
        </div>
      </div>
    </section>
  );
}
