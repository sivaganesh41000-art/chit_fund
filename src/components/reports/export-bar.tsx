"use client";

import { FileSpreadsheet, FileText, Loader2, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { ReportDoc } from "@/lib/reports/doc";
import { cn } from "@/lib/utils";

type Kind = "xlsx" | "pdf";

const FONTS = ["/fonts/PlusJakartaSans_400Regular.ttf", "/fonts/PlusJakartaSans_700Bold.ttf"];

async function fetchFont(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Font ${res.status}`);
  return res.arrayBuffer();
}

/** Builds the file in the browser; the writers load only when a button is pressed. */
async function makeFile(doc: ReportDoc, kind: Kind): Promise<File> {
  if (kind === "xlsx") {
    const { buildXlsx, XLSX_MIME } = await import("@/lib/reports/xlsx");
    return new File([buildXlsx(doc) as BlobPart], `${doc.fileName}.xlsx`, { type: XLSX_MIME });
  }
  const [{ buildPdf }, regular, bold] = await Promise.all([import("@/lib/reports/pdf"), fetchFont(FONTS[0]!), fetchFont(FONTS[1]!)]);
  const bytes = await buildPdf(doc, { regular, bold });
  return new File([bytes as BlobPart], `${doc.fileName}.pdf`, { type: "application/pdf" });
}

function download(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Excel · PDF · Share (the phone's share sheet, e.g. WhatsApp, when the browser supports files). */
export function ExportBar({ doc, className }: { doc: ReportDoc; className?: string }) {
  const [busy, setBusy] = useState<Kind | "share" | null>(null);
  const [canShare, setCanShare] = useState(false);

  useEffect(() => {
    try {
      const probe = new File([""], "probe.pdf", { type: "application/pdf" });
      setCanShare(Boolean(navigator.canShare?.({ files: [probe] })));
    } catch {
      setCanShare(false);
    }
  }, []);

  const run = async (kind: Kind, share = false) => {
    setBusy(share ? "share" : kind);
    try {
      const file = await makeFile(doc, kind);
      if (share) {
        await navigator.share({ files: [file], title: doc.title });
      } else {
        download(file);
        toast.success(`Saved ${file.name}`, { description: "Look in your Downloads folder" });
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError") {
        console.error(error);
        toast.error(kind === "pdf" ? "Couldn't make the PDF" : "Couldn't make the Excel file", { description: "Check your connection and try again." });
      }
    } finally {
      setBusy(null);
    }
  };

  const spinner = <Loader2 className="h-4 w-4 animate-spin" />;
  return (
    <div className={cn("flex gap-2", className)}>
      <Button variant="glass" className="flex-1" onClick={() => run("xlsx")} disabled={busy !== null} aria-label="Download as Excel">
        {busy === "xlsx" ? spinner : <FileSpreadsheet className="h-4 w-4 text-emerald-500" />} Excel
      </Button>
      <Button variant="glass" className="flex-1" onClick={() => run("pdf")} disabled={busy !== null} aria-label="Download as PDF">
        {busy === "pdf" ? spinner : <FileText className="h-4 w-4 text-rose-500" />} PDF
      </Button>
      {canShare && (
        <Button size="icon" onClick={() => run("pdf", true)} disabled={busy !== null} aria-label="Share PDF" title="Share PDF">
          {busy === "share" ? spinner : <Share2 className="h-5 w-5" />}
        </Button>
      )}
    </div>
  );
}
