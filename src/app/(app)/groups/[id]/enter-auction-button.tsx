"use client";

import { Gavel } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { AuctionGroup } from "@/lib/auction";
import { AuctionSheet } from "./auction-sheet";

/**
 * "Enter auction result" in the group header (owner only). The sheet stays mounted when
 * the last open month is filled, so the success view isn't cut off by the page refresh.
 * `autoOpen` comes from `?enter=1` (the "+" → Enter Auction → pick a group flow).
 */
export function EnterAuctionButton({
  group,
  today,
  canEnter,
  autoOpen,
}: {
  group: AuctionGroup;
  today: string;
  canEnter: boolean;
  autoOpen?: boolean;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!autoOpen) return;
    setOpen(true);
    // Drop "enter=1" so a refresh or back doesn't open the sheet again.
    const url = new URL(window.location.href);
    url.searchParams.delete("enter");
    window.history.replaceState(null, "", url);
  }, [autoOpen]);

  return (
    <>
      {canEnter && (
        <Button size="sm" variant="glass" className="border-white/0 bg-white text-violet-700 shadow-lg shadow-black/10 hover:bg-white/90" onClick={() => setOpen(true)}>
          <Gavel className="h-4 w-4" /> Enter auction result
        </Button>
      )}
      <AuctionSheet group={group} editing={null} open={open} onClose={() => setOpen(false)} today={today} />
    </>
  );
}
