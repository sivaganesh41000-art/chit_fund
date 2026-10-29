"use client";

import { motion } from "framer-motion";
import { CircleAlert, CircleCheck } from "lucide-react";
import type { ActionResult } from "@/lib/auth/actions-result";
import { cn } from "@/lib/utils";

/** Inline result of a form action. Errors give a small shake so they are noticed. */
export function FormAlert({ result, className }: { result: ActionResult; className?: string }) {
  if (!result) return null;
  const error = !result.ok;
  return (
    <motion.p
      key={error ? result.error : result.message}
      role={error ? "alert" : "status"}
      initial={{ x: 0 }}
      animate={error ? { x: [0, -8, 8, -5, 5, 0] } : { x: 0 }}
      transition={{ duration: 0.4 }}
      className={cn(
        "flex items-start gap-2 rounded-2xl px-3.5 py-3 text-sm font-semibold",
        error ? "bg-overdue-bg text-overdue" : "bg-paid-bg text-paid",
        className,
      )}
    >
      {error ? <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> : <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" />}
      {error ? result.error : result.message}
    </motion.p>
  );
}
