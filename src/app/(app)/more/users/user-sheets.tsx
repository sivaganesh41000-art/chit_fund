"use client";

import { Bell, ChevronRight, Mail, UserPlus, UserRound } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { RoleBadge } from "@/components/features/role-badge";
import { UserAvatar } from "@/components/features/user-avatar";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { Field, Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { SubmitButton } from "@/components/ui/submit-button";
import { Switch } from "@/components/ui/switch";
import type { ActionResult } from "@/lib/auth/actions-result";
import type { Role } from "@/lib/rules";
import { addUserAction, resetPasswordAction, updateUserAction } from "./actions";
import { RolePicker } from "./role-picker";

/** What the browser is allowed to know about a user (never the password hash). */
export interface UserRow {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  notifyByEmail: boolean;
}

/** Toast + close the sheet when an action succeeds. */
function useCloseOnSuccess(result: ActionResult, setOpen: (open: boolean) => void) {
  useEffect(() => {
    if (result?.ok) {
      toast.success(result.message);
      setOpen(false);
    }
  }, [result, setOpen]);
}

function fieldError(result: ActionResult, name: string) {
  return result && !result.ok && result.field === name ? result.error : undefined;
}

export function AddUserSheet() {
  const [open, setOpen] = useState(false);
  const [result, action] = useActionState(addUserAction, null);
  useCloseOnSuccess(result, setOpen);

  return (
    <BottomSheet
      open={open}
      onOpenChange={setOpen}
      title="Add a user"
      description="They sign in with this email and password."
      trigger={
        <Button size="sm">
          <UserPlus className="h-4 w-4" /> Add user
        </Button>
      }
    >
      <form action={action} className="space-y-4 pt-2">
        {result && !result.ok && !result.field && <FormAlert result={result} />}
        <Field label="Name" htmlFor="new-name" error={fieldError(result, "name")}>
          <Input id="new-name" name="name" required minLength={2} icon={UserRound} placeholder="e.g. Ramesh" autoComplete="off" />
        </Field>
        <Field label="Email" htmlFor="new-email" error={fieldError(result, "email")}>
          <Input id="new-email" name="email" type="email" required icon={Mail} placeholder="name@example.com" autoComplete="off" autoCapitalize="none" />
        </Field>
        <Field label="Password" htmlFor="new-password" error={fieldError(result, "password")} hint="At least 8 characters. Share it with them privately.">
          <PasswordInput id="new-password" name="password" required minLength={8} autoComplete="new-password" />
        </Field>
        <RolePicker defaultValue="Collector" />
        <Switch name="notifyByEmail" label="Email overdue reports" description="Send them the daily overdue summary" />
        <SubmitButton size="lg" className="w-full" pendingLabel="Adding…">
          Add user
        </SubmitButton>
      </form>
    </BottomSheet>
  );
}

export function EditUserSheet({ user, isSelf }: { user: UserRow; isSelf: boolean }) {
  const [open, setOpen] = useState(false);
  const [saveResult, saveAction] = useActionState(updateUserAction, null);
  const [resetResult, resetAction] = useActionState(resetPasswordAction, null);
  useCloseOnSuccess(saveResult, setOpen);
  useCloseOnSuccess(resetResult, setOpen);

  return (
    <BottomSheet
      open={open}
      onOpenChange={setOpen}
      title={user.name}
      description={user.email}
      trigger={
        <button
          type="button"
          className="flex w-full items-center gap-3 rounded-2xl px-2 py-3 text-left transition hover:bg-fg/[0.04] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <UserAvatar name={user.name} className={user.active ? undefined : "grayscale"} />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className="truncate text-sm font-bold">{user.name}</span>
              {isSelf && <span className="rounded-full bg-fg/10 px-2 py-0.5 text-[10px] font-bold">You</span>}
            </span>
            <span className="block truncate text-xs text-muted">{user.email}</span>
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <RoleBadge role={user.role} />
              {!user.active && (
                <span className="rounded-full bg-overdue-bg px-2.5 py-1 text-[11px] font-bold text-overdue">Disabled</span>
              )}
              {user.notifyByEmail && (
                <span className="inline-flex items-center gap-1 rounded-full bg-fg/[0.06] px-2.5 py-1 text-[11px] font-semibold text-muted">
                  <Bell className="h-3 w-3" /> Email reports
                </span>
              )}
            </span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted" />
        </button>
      }
    >
      <form action={saveAction} className="space-y-4 pt-2">
        <input type="hidden" name="id" value={user.id} />
        {saveResult && !saveResult.ok && !saveResult.field && <FormAlert result={saveResult} />}
        <Field label="Name" htmlFor={`name-${user.id}`} error={fieldError(saveResult, "name")}>
          <Input id={`name-${user.id}`} name="name" required minLength={2} defaultValue={user.name} icon={UserRound} autoComplete="off" />
        </Field>
        <Field label="Email" htmlFor={`email-${user.id}`} error={fieldError(saveResult, "email")} hint={isSelf ? "You'll sign in with this email from now on." : "They'll sign in with this email from now on."}>
          <Input id={`email-${user.id}`} name="email" type="email" required defaultValue={user.email} icon={Mail} autoComplete="off" autoCapitalize="none" />
        </Field>
        <RolePicker defaultValue={user.role} disabled={isSelf} />
        <div className="rounded-2xl border border-line px-3 py-2">
          <Switch
            name="active"
            defaultChecked={user.active}
            disabled={isSelf}
            label="Can sign in"
            description={isSelf ? "You can't disable your own account" : "Turn off to block this user immediately"}
          />
          <div className="my-2 h-px bg-line" />
          <Switch name="notifyByEmail" defaultChecked={user.notifyByEmail} label="Email overdue reports" description="Daily overdue summary by Gmail" />
        </div>
        <SubmitButton size="lg" className="w-full" pendingLabel="Saving…">
          Save changes
        </SubmitButton>
      </form>

      {!isSelf && (
        <form action={resetAction} className="mt-6 space-y-3 border-t border-line pt-5">
          <input type="hidden" name="id" value={user.id} />
          <p className="text-sm font-bold">Reset password</p>
          {resetResult && !resetResult.ok && <FormAlert result={resetResult} />}
          <Field label="New password" htmlFor={`reset-${user.id}`} hint="They'll be signed out on every device.">
            <PasswordInput id={`reset-${user.id}`} name="password" required minLength={8} autoComplete="new-password" />
          </Field>
          <SubmitButton variant="glass" size="lg" className="w-full" pendingLabel="Resetting…">
            Reset password
          </SubmitButton>
        </form>
      )}
    </BottomSheet>
  );
}
