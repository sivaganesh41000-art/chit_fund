import { unstable_rethrow } from "next/navigation";
import { DomainError } from "@/lib/db/errors";
import { ForbiddenError } from "./permissions";

/** What every form's server action returns to `useActionState`. */
export type ActionResult = { ok: true; message: string } | { ok: false; error: string; field?: string } | null;

/** Turn known errors into messages for the form; log anything unexpected. */
export function toActionError(error: unknown): ActionResult {
  // redirect()/notFound() work by throwing; they must reach Next.js untouched.
  unstable_rethrow(error);
  if (error instanceof DomainError) return { ok: false, error: error.message, field: error.field };
  if (error instanceof ForbiddenError) return { ok: false, error: error.message };
  console.error(error);
  return { ok: false, error: "Something went wrong. Please try again." };
}
