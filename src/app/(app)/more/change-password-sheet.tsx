"use client";

import { ChevronRight, KeyRound } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { FormAlert } from "@/components/ui/form-alert";
import { Field } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { SubmitButton } from "@/components/ui/submit-button";
import { changePasswordAction } from "./actions";
import { SettingsRow } from "./settings-row";

export function ChangePasswordSheet() {
  const [open, setOpen] = useState(false);
  const [result, action] = useActionState(changePasswordAction, null);

  useEffect(() => {
    if (result?.ok) {
      toast.success(result.message);
      setOpen(false);
    }
  }, [result]);

  const fieldError = (name: string) => (result && !result.ok && result.field === name ? result.error : undefined);

  return (
    <BottomSheet
      open={open}
      onOpenChange={setOpen}
      title="Change password"
      description="Use at least 8 characters. Other devices will be signed out."
      trigger={
        <SettingsRow icon={KeyRound} tint="from-indigo-500 to-violet-500" label="Change password" hint="Update your sign-in password">
          <ChevronRight className="h-5 w-5 text-muted" />
        </SettingsRow>
      }
    >
      <form action={action} className="space-y-4 pt-2">
        {result && !result.ok && !result.field && <FormAlert result={result} />}
        <Field label="Current password" htmlFor="current" error={fieldError("current")}>
          <PasswordInput id="current" name="current" autoComplete="current-password" required aria-invalid={!!fieldError("current")} />
        </Field>
        <Field label="New password" htmlFor="next" error={fieldError("next")} hint="At least 8 characters">
          <PasswordInput id="next" name="next" autoComplete="new-password" minLength={8} required aria-invalid={!!fieldError("next")} />
        </Field>
        <Field label="Confirm new password" htmlFor="confirm" error={fieldError("confirm")}>
          <PasswordInput id="confirm" name="confirm" autoComplete="new-password" minLength={8} required aria-invalid={!!fieldError("confirm")} />
        </Field>
        <SubmitButton size="lg" className="w-full" pendingLabel="Saving…">
          Update password
        </SubmitButton>
      </form>
    </BottomSheet>
  );
}
