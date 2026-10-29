"use client";

import { HeartHandshake, Home, Mail, MapPin, Phone, TriangleAlert, UserRound } from "lucide-react";
import { Field, Input, inputClass } from "@/components/ui/input";
import type { ActionResult } from "@/lib/auth/actions-result";
import { cn } from "@/lib/utils";

export interface CustomerFormValues {
  name: string;
  phone: string;
  email: string;
  area: string;
  address: string;
  nominee: string;
}

export const emptyCustomer: CustomerFormValues = { name: "", phone: "", email: "", area: "", address: "", nominee: "" };

export interface NameIndexEntry {
  id: string;
  name: string;
  area?: string;
  phoneEnd: string;
}

/**
 * The customer fields, controlled so a failed save never wipes what was typed.
 * `nameIndex` (new customers only) warns when someone with the same name already exists.
 */
export function CustomerFields({
  values,
  onChange,
  result,
  nameIndex,
  idPrefix = "c",
}: {
  values: CustomerFormValues;
  onChange: (values: CustomerFormValues) => void;
  result: ActionResult;
  nameIndex?: NameIndexEntry[];
  idPrefix?: string;
}) {
  const set = (key: keyof CustomerFormValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    onChange({ ...values, [key]: e.target.value });
  const error = (field: string) => (result && !result.ok && result.field === field ? result.error : undefined);
  const id = (field: string) => `${idPrefix}-${field}`;

  const wanted = values.name.trim().toLowerCase();
  const sameName = wanted.length > 1 && nameIndex ? nameIndex.filter((c) => c.name.trim().toLowerCase() === wanted) : [];

  return (
    <div className="space-y-4">
      <Field label="Full name" htmlFor={id("name")} error={error("name")}>
        <Input id={id("name")} name="name" value={values.name} onChange={set("name")} icon={UserRound} required autoComplete="off" aria-invalid={!!error("name")} />
      </Field>
      {sameName.length > 0 && (
        <p className="-mt-2 flex gap-2 rounded-2xl bg-partial-bg px-3 py-2 text-xs font-semibold text-partial">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Already have {sameName.length === 1 ? "a customer" : `${sameName.length} customers`} with this name:{" "}
            {sameName.map((c) => `${c.area ?? "no area"} · phone …${c.phoneEnd}`).join("; ")}. Make sure this is a different person,
            and add their area so they&apos;re easy to tell apart.
          </span>
        </p>
      )}
      <Field label="Mobile number" htmlFor={id("phone")} error={error("phone")} hint="10-digit Indian mobile number">
        <Input id={id("phone")} name="phone" value={values.phone} onChange={set("phone")} icon={Phone} inputMode="tel" required autoComplete="off" placeholder="98765 43210" aria-invalid={!!error("phone")} />
      </Field>
      <Field label="Area" htmlFor={id("area")} error={error("area")} hint="Helps tell apart people with the same name">
        <Input id={id("area")} name="area" value={values.area} onChange={set("area")} icon={MapPin} autoComplete="off" placeholder="e.g. Tambaram" />
      </Field>
      <Field label="Email" htmlFor={id("email")} error={error("email")} hint="Optional — for payment reminder emails">
        <Input id={id("email")} name="email" type="email" value={values.email} onChange={set("email")} icon={Mail} autoComplete="off" autoCapitalize="none" aria-invalid={!!error("email")} />
      </Field>
      <Field label="Address" htmlFor={id("address")} error={error("address")}>
        <div className="relative">
          <Home className="pointer-events-none absolute left-4 top-3.5 h-[18px] w-[18px] text-muted" aria-hidden />
          <textarea id={id("address")} name="address" value={values.address} onChange={set("address")} rows={2} className={cn(inputClass, "h-auto py-3 pl-11")} />
        </div>
      </Field>
      <Field label="Nominee" htmlFor={id("nominee")} error={error("nominee")}>
        <Input id={id("nominee")} name="nominee" value={values.nominee} onChange={set("nominee")} icon={HeartHandshake} autoComplete="off" />
      </Field>
    </div>
  );
}
