"use client";

import { ChevronRight, KeyRound } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { FormAlert } from "@/components/ui/form-alert";
import { Field, Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { SubmitButton } from "@/components/ui/submit-button";
import { changePasswordAction } from "./actions";
import { SettingsRow } from "./settings-row";

export function ChangePasswordSheet() {
  const [open, setOpen] = useState(false);
  const [result, action] = useActionState(changePasswordAction, null);
  // The code box appears once a code has been emailed; editing a password hides it again.
  const [codeSent, setCodeSent] = useState(false);
  const [lastResult, setLastResult] = useState(result);
  // Controlled, because React clears uncontrolled fields after every form action.
  const [values, setValues] = useState({ current: "", next: "", confirm: "" });
  const bind = (name: "current" | "next" | "confirm") => ({
    value: values[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      setValues((v) => ({ ...v, [name]: e.target.value }));
      if (name !== "current") setCodeSent(false);
    },
  });

  if (result !== lastResult) {
    setLastResult(result);
    if (result?.ok && result.message === "code-sent") setCodeSent(true);
  }

  useEffect(() => {
    if (result?.ok && result.message !== "code-sent") {
      toast.success(result.message);
      setOpen(false);
      setCodeSent(false);
      setValues({ current: "", next: "", confirm: "" });
    }
  }, [result]);

  const fieldError = (name: string) => (result && !result.ok && result.field === name ? result.error : undefined);

  return (
    <BottomSheet
      open={open}
      onOpenChange={setOpen}
      title="Change password"
      description="A 6-digit code is emailed to the owner. Other devices will be signed out."
      trigger={
        <SettingsRow icon={KeyRound} tint="from-indigo-500 to-violet-500" label="Change password" hint="Needs a code from the owner's email">
          <ChevronRight className="h-5 w-5 text-muted" />
        </SettingsRow>
      }
    >
      <form action={action} className="space-y-4 pt-2">
        {result && !result.ok && !result.field && <FormAlert result={result} />}
        <Field label="Current password" htmlFor="current" error={fieldError("current")}>
          <PasswordInput id="current" name="current" {...bind("current")} autoComplete="current-password" required aria-invalid={!!fieldError("current")} />
        </Field>
        <Field label="New password" htmlFor="next" error={fieldError("next")} hint="At least 8 characters">
          <PasswordInput id="next" name="next" {...bind("next")} autoComplete="new-password" minLength={8} required aria-invalid={!!fieldError("next")} />
        </Field>
        <Field label="Confirm new password" htmlFor="confirm" error={fieldError("confirm")}>
          <PasswordInput id="confirm" name="confirm" {...bind("confirm")} autoComplete="new-password" minLength={8} required aria-invalid={!!fieldError("confirm")} />
        </Field>

        {codeSent && (
          <Field label="Code from the owner's email" htmlFor="code" error={fieldError("code")} hint="Valid for 10 minutes">
            <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" required aria-invalid={!!fieldError("code")} />
          </Field>
        )}

        {codeSent ? (
          <div className="space-y-2">
            <SubmitButton size="lg" className="w-full" name="intent" value="confirm" pendingLabel="Saving…">
              Update password
            </SubmitButton>
            <SubmitButton size="lg" variant="ghost" className="w-full" name="intent" value="send" formNoValidate pendingLabel="Sending…">
              Send a new code
            </SubmitButton>
          </div>
        ) : (
          <SubmitButton size="lg" className="w-full" name="intent" value="send" pendingLabel="Sending code…">
            Email the owner a code
          </SubmitButton>
        )}
      </form>
    </BottomSheet>
  );
}
