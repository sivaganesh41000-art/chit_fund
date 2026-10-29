import { notFound } from "next/navigation";
import { ReceiptCard } from "@/components/features/receipt-card";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { getReceipt } from "@/lib/services/payments";
import { ReceiptActions } from "./receipt-actions";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const receipt = await getReceipt((await params).id);
  return { title: receipt ? `Receipt ${receipt.receiptNo}` : "Receipt" };
}

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, me] = await Promise.all([params, requireUser()]);
  const receipt = await getReceipt(id);
  if (!receipt) notFound();

  return (
    <div className="mx-auto max-w-md space-y-5">
      <ReceiptCard receipt={receipt} />
      <ReceiptActions receipt={receipt} canDelete={can(me.role, "payments.delete")} />
    </div>
  );
}
