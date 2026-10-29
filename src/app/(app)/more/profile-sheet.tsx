"use client";

import { ChevronRight, UserPen } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { FormAlert } from "@/components/ui/form-alert";
import { Field, Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { SubmitButton } from "@/components/ui/submit-button";
import { updateProfileAction } from "./actions";
import { SettingsRow } from "./settings-row";

/** Edit your own name and sign-in email (the password field appears when the email changes). */
export function ProfileSheet({ name, email }: { name: string; email: string }) {
  const [open, setOpen] = useState(false);
  const [newEmail, setNewEmail] = useState(email);
  const [result, action] = useActionState(updateProfileAction, null);

  useEffect(() => {
    if (result?.ok) {
      toast.success(result.message);
      setOpen(false);
    }
  }, [result]);
  useEffect(() => {
    if (open) setNewEmail(email);
  }, [open, email]);

  const fieldError = (field: string) => (result && !result.ok && result.field === field ? result.error : undefined);
  const emailChanged = newEmail.trim().toLowerCase() !== email;

  return (
    <BottomSheet
      open={open}
      onOpenChange={setOpen}
      title="Edit profile"
      description="Your name appears on receipts and auction entries you record."
      trigger={
        <SettingsRow icon={UserPen} tint="from-pink-500 to-rose-500" label="Edit profile" hint="Name and sign-in email">
          <ChevronRight className="h-5 w-5 text-muted" />
        </SettingsRow>
      }
    >
      <form action={action} className="space-y-4 pt-2">
        {result && !result.ok && !result.field && <FormAlert result={result} />}
        <Field label="Name" htmlFor="name" error={fieldError("name")}>
          <Input id="name" name="name" defaultValue={name} autoComplete="name" required minLength={2} aria-invalid={!!fieldError("name")} />
        </Field>
        <Field label="Email" htmlFor="email" error={fieldError("email")} hint="You sign in with this">
          <Input
            id="email"
            name="email"
            type="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            autoComplete="email"
            required
            aria-invalid={!!fieldError("email")}
          />
        </Field>
        {emailChanged && (
          <Field label="Your password" htmlFor="password" error={fieldError("password")} hint="Needed to change your sign-in email">
            <PasswordInput id="password" name="password" autoComplete="current-password" required aria-invalid={!!fieldError("password")} />
          </Field>
        )}
        <SubmitButton size="lg" className="w-full" pendingLabel="Saving…">
          Save
        </SubmitButton>
      </form>
    </BottomSheet>
  );
}
