"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionError, type ActionResult } from "@/lib/auth/actions-result";
import { requirePermission } from "@/lib/auth/session";
import { deletePayment, getPayment, recordPayment } from "@/lib/db";
import type { ReceiptData } from "@/lib/receipt";
import { getReceipt } from "@/lib/services/payments";
import type { PaymentInput } from "@/lib/validation";

type Failure = Extract<ActionResult, { ok: false }>;
export type RecordPaymentResult = { ok: true; receipt: ReceiptData } | Failure;

/** Owners and collectors can record; the signed-in user is saved as "recorded by". */
export async function recordPaymentAction(input: Omit<PaymentInput, "recordedById">): Promise<RecordPaymentResult> {
  try {
    const me = await requirePermission("payments.record");
    const payment = await recordPayment({ ...input, recordedById: me.id });
    const receipt = await getReceipt(payment.id);
    revalidatePath("/payments");
    revalidatePath(`/groups/${payment.groupId}`);
    revalidatePath(`/customers/${payment.customerId}`);
    return { ok: true, receipt: receipt! };
  } catch (error) {
    return toActionError(error) as Failure;
  }
}

/** Owner-only correction. Takes the amount back out of the member's total. */
export async function deletePaymentAction(paymentId: string): Promise<ActionResult> {
  try {
    await requirePermission("payments.delete");
    const payment = await getPayment(paymentId);
    await deletePayment(paymentId);
    if (payment) {
      revalidatePath(`/groups/${payment.groupId}`);
      revalidatePath(`/customers/${payment.customerId}`);
    }
  } catch (error) {
    return toActionError(error);
  }
  redirect("/payments?deleted=1");
}
