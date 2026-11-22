"use client";

import { motion } from "framer-motion";
import { ArrowRight, Info, Mail } from "lucide-react";
import { useActionState, useState } from "react";
import { FormAlert } from "@/components/ui/form-alert";
import { Field, Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { SubmitButton } from "@/components/ui/submit-button";
import { Switch } from "@/components/ui/switch";
import { login } from "./actions";

export function LoginForm({ next, expired }: { next: string; expired: boolean }) {
  const [result, action] = useActionState(login, null);
  // Controlled so a wrong password doesn't wipe the email the user typed.
  const [email, setEmail] = useState("");

  return (
    <motion.form
      action={action}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1], delay: 0.1 }}
      className="w-full space-y-4 rounded-[1.75rem_1.75rem_1.75rem_0.5rem] bg-[var(--bg-elev)] p-6 shadow-soft sm:p-7"
    >
      <input type="hidden" name="next" value={next} />

      {expired && !result && (
        <p className="flex items-start gap-2 rounded-2xl bg-indigo-500/12 px-3.5 py-3 text-sm font-semibold text-indigo-600 dark:text-indigo-300">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          Your session ended. Please sign in again.
        </p>
      )}
      <FormAlert result={result} />

      <Field label="Email" htmlFor="email">
        <Input
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          required
          icon={Mail}
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={result?.ok === false || undefined}
        />
      </Field>

      <Field label="Password" htmlFor="password">
        <PasswordInput
          id="password"
          name="password"
          autoComplete="current-password"
          required
          placeholder="Your password"
          aria-invalid={result?.ok === false || undefined}
        />
      </Field>

      <Switch name="remember" defaultChecked label="Remember me" description="Stay signed in on this phone for 30 days" />

      <SubmitButton size="lg" className="w-full" pendingLabel="Signing in…">
        Sign in <ArrowRight className="h-5 w-5" />
      </SubmitButton>

      <p className="text-center text-xs text-muted">Forgot your password? Ask the owner to reset it.</p>
    </motion.form>
  );
}
