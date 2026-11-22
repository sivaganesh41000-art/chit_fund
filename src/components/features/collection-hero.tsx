"use client";

import { motion } from "framer-motion";
import { TrendingUp } from "lucide-react";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { formatINR } from "@/lib/format";

/** Navy card at the top of the dashboard: this month's collection vs expected. */
export function CollectionHero({ collected, expected }: { collected: number; expected: number }) {
  const percent = expected > 0 ? Math.round((collected / expected) * 100) : 0;

  return (
    <section className="relative overflow-hidden rounded-[1.25rem] bg-[var(--brand-fill)] p-5 text-white shadow-soft">
      <div className="flex items-center gap-5">
        <motion.div
          className="grid h-[104px] w-[104px] shrink-0 place-items-center rounded-full"
          style={{ background: `conic-gradient(#7fe0b4 0 ${percent}%, rgb(255 255 255 / 0.18) 0)` }}
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        >
          <span className="font-display grid h-[80px] w-[80px] place-items-center rounded-full bg-[var(--brand-fill)] text-xl font-bold">
            {percent}%
          </span>
        </motion.div>

        <div className="min-w-0">
          <p className="text-sm font-semibold text-white/70">This month&apos;s collection</p>
          <AnimatedNumber
            value={collected}
            format="inr"
            className="font-display mt-0.5 block text-[34px] font-bold leading-[1.05]"
          />
          <p className="mt-1.5 text-sm text-white/70">
            of <span className="tabular font-semibold text-white">{formatINR(expected)}</span>
          </p>
        </div>
      </div>

      <p className="tabular mt-4 flex items-center justify-center gap-1.5 rounded-xl bg-white/12 px-3.5 py-2.5 text-sm font-semibold">
        <TrendingUp className="h-4 w-4" /> {formatINR(Math.max(expected - collected, 0))} still to collect
      </p>
    </section>
  );
}
