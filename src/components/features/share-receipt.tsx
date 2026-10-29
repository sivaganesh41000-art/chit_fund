"use client";

import { Loader2, MessageCircle, Share2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { receiptText, type ReceiptData } from "@/lib/receipt";
import { renderReceiptImage } from "@/lib/receipt-image";
import { cn } from "@/lib/utils";

/** Share the receipt image through the phone's share sheet (WhatsApp, Gmail, …). */
export function ShareReceiptButton({ receipt, className }: { receipt: ReceiptData; className?: string }) {
  const [busy, setBusy] = useState(false);

  const share = async () => {
    setBusy(true);
    const text = receiptText(receipt);
    try {
      const blob = await renderReceiptImage(receipt);
      const file = new File([blob], `${receipt.receiptNo}.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text, title: `Receipt ${receipt.receiptNo}` });
      } else if (navigator.share) {
        await navigator.share({ text, title: `Receipt ${receipt.receiptNo}` });
      } else {
        // Computers without a share sheet: save the image and copy the text.
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = file.name;
        a.click();
        URL.revokeObjectURL(url);
        await navigator.clipboard?.writeText(text).catch(() => undefined);
        toast.success("Receipt image saved and text copied");
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError") toast.error("Couldn't share the receipt");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button type="button" size="lg" className={className} onClick={share} disabled={busy}>
      {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Share2 className="h-5 w-5" />}
      Share receipt
    </Button>
  );
}

/** Opens WhatsApp on the customer's own number with the receipt text ready to send. */
export function WhatsAppReceiptLink({ receipt, className }: { receipt: ReceiptData; className?: string }) {
  const href = `https://wa.me/91${receipt.customerPhone}?text=${encodeURIComponent(receiptText(receipt))}`;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "inline-flex h-14 items-center justify-center gap-2 rounded-2xl bg-[#25D366] px-6 text-base font-semibold text-white transition active:scale-[0.97]",
        className,
      )}
    >
      <MessageCircle className="h-5 w-5" /> WhatsApp customer
    </a>
  );
}
