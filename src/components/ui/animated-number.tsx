"use client";

import { animate, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";
import { formatINR, formatINRCompact, formatNumber } from "@/lib/format";

const formatters = {
  number: formatNumber,
  inr: formatINR,
  inrCompact: formatINRCompact,
};

/** Counts up from 0 to `value` when it first appears (dashboard stat cards). */
export function AnimatedNumber({
  value,
  format = "number",
  className,
}: {
  value: number;
  format?: keyof typeof formatters;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  const fmt = formatters[format];
  const [display, setDisplay] = useState(() => fmt(0));

  useEffect(() => {
    if (reduceMotion) {
      setDisplay(fmt(value));
      return;
    }
    const controls = animate(0, value, {
      duration: 1.2,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setDisplay(fmt(Math.round(v))),
    });
    return () => controls.stop();
  }, [value, fmt, reduceMotion]);

  return <span className={className ? `tabular ${className}` : "tabular"}>{display}</span>;
}
