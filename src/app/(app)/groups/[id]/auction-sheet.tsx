"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Check, Gavel, Loader2, MessageCircle, Search, Trash2, TriangleAlert, Trophy } from "lucide-react";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Field, Input, inputClass } from "@/components/ui/input";
import { RupeeInput } from "@/components/ui/rupee-input";
import {
  auctionResultText,
  auctionSplit,
  canEnterAuction,
  eligibleWinners,
  nextAuctionMonth,
  openMonths,
  suggestedPrize,
  type AuctionEntry,
  type AuctionGroup,
  type AuctionMember,
} from "@/lib/auction";
import { formatDate, formatINR, formatINRCompact, formatPhone } from "@/lib/format";
import { cn } from "@/lib/utils";
import { createAuctionAction, deleteAuctionAction, updateAuctionAction } from "../actions";

type Saved = Parameters<typeof auctionResultText>[0];

/**
 * Enter (or, with `editing`, correct) one month's auction result: month, winner from the
 * members who haven't won yet, discount, prize, date and notes. Owner only.
 */
export function AuctionSheet({
  group,
  editing,
  open,
  onClose,
  today,
}: {
  group: AuctionGroup;
  editing: AuctionEntry | null;
  open: boolean;
  onClose: () => void;
  today: string;
}) {
  const [month, setMonth] = useState(1);
  const [winnerId, setWinnerId] = useState<string | null>(null);
  const [picking, setPicking] = useState(true);
  const [query, setQuery] = useState("");
  const [bid, setBid] = useState<number | null>(null);
  const [prize, setPrize] = useState<number | null>(null);
  const [prizeEdited, setPrizeEdited] = useState(false);
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, startTransition] = useTransition();

  const months = useMemo(() => openMonths(group, today, editing ?? undefined), [group, today, editing]);
  const winners = useMemo(
    () => eligibleWinners(group, editing ?? undefined).sort((a, b) => a.ticketNo - b.ticketNo),
    [group, editing],
  );
  const winner = winners.find((m) => m.membershipId === winnerId);
  // When editing, the current winner is listed too but hasn't "not won".
  const yetToWin = winners.length - (editing ? 1 : 0);
  const suggested = bid === null ? null : suggestedPrize(group.chitValue, bid);
  const split = bid === null ? null : auctionSplit(group, month, bid);

  // Fresh form each time the sheet opens. Deliberately not tied to `group`, which
  // changes after a save and would wipe the success view.
  useEffect(() => {
    if (!open) return;
    setMonth(editing?.monthNo ?? nextAuctionMonth(group, today) ?? 1);
    setWinnerId(editing?.winnerMembershipId ?? null);
    setPicking(!editing);
    setQuery("");
    setBid(editing?.bidDiscount ?? null);
    setPrize(editing?.prizeAmountPaid ?? null);
    setPrizeEdited(!!editing && editing.prizeAmountPaid !== suggestedPrize(group.chitValue, editing.bidDiscount));
    setDate(editing?.auctionDate ?? today);
    setNotes(editing?.notes ?? "");
    setError(null);
    setSaved(null);
    setConfirmDelete(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  // A field's error goes away as soon as it is changed.
  const clearError = (field: string) => error?.field === field && setError(null);

  const changeBid = (value: number | null) => {
    clearError("bidDiscount");
    setBid(value);
    // The prize follows the discount until the owner types their own (e.g. dues deducted).
    if (!prizeEdited) setPrize(value === null ? null : suggestedPrize(group.chitValue, value));
  };

  const monthLabel = months.find((m) => m.no === month)?.label ?? `Month ${month}`;
  const ready = !!winner && bid !== null && !!prize;

  const save = () =>
    startTransition(async () => {
      if (!winner || bid === null || !prize) return;
      setError(null);
      const fields = {
        monthNo: month,
        winnerMembershipId: winner.membershipId,
        bidDiscount: bid,
        prizeAmountPaid: prize,
        auctionDate: date,
        notes,
      };
      const result = editing
        ? await updateAuctionAction(editing.id, fields)
        : await createAuctionAction({ groupId: group.groupId, ...fields });
      if (!result?.ok) {
        if (result) setError({ message: result.error, field: result.field });
        if (result?.field === "winnerMembershipId") setPicking(true);
        return;
      }
      if (editing) {
        toast.success(result.message);
        onClose();
        return;
      }
      setSaved({
        groupName: group.groupName,
        monthLabel,
        winnerName: winner.name,
        ticketNo: winner.ticketNo,
        bidDiscount: bid,
        prizeAmountPaid: prize,
        auctionDate: date,
        ...(split && { dividend: split.dividend, installment: split.installment }),
      });
    });

  const remove = () =>
    startTransition(async () => {
      if (!editing) return;
      const result = await deleteAuctionAction(editing.id);
      if (result?.ok) {
        toast.success(result.message);
        onClose();
      } else if (result) {
        setError({ message: result.error });
      }
    });

  const nothingToEnter = !editing && !canEnterAuction(group, today);

  return (
    <BottomSheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={saved ? "Auction saved" : editing ? "Edit auction result" : "Enter auction result"}
      description={group.groupName}
    >
      <AnimatePresence mode="wait" initial={false}>
        {saved ? (
          <motion.div key="done" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-4 pt-2">
            <WinnerCelebration saved={saved} />
            <div className="grid gap-2">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(auctionResultText(saved))}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-14 items-center justify-center gap-2 rounded-2xl bg-[#25D366] px-6 text-base font-semibold text-white transition active:scale-[0.97]"
              >
                <MessageCircle className="h-5 w-5" /> Share in WhatsApp group
              </a>
              <Button variant="glass" size="lg" onClick={onClose}>
                Done
              </Button>
            </div>
          </motion.div>
        ) : nothingToEnter ? (
          <motion.div key="none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col items-center py-8 text-center">
            <Trophy className="h-12 w-12 text-amber-400" />
            <p className="mt-3 font-bold">{winners.length === 0 ? "Everyone has won" : "Up to date"}</p>
            <p className="text-sm text-muted">
              {winners.length === 0
                ? "Every member of this group has already won an auction."
                : "Every month that has started already has a result."}
            </p>
          </motion.div>
        ) : (
          <motion.div key="form" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4 pt-2">
            <Field label="Auction for" htmlFor="auction-month" error={error?.field === "monthNo" ? error.message : undefined}>
              <select
                id="auction-month"
                value={month}
                onChange={(e) => {
                  clearError("monthNo");
                  setMonth(Number(e.target.value));
                }}
                className={cn(inputClass, "font-semibold [&>option]:bg-elev")}
              >
                {months.map((m) => (
                  <option key={m.no} value={m.no}>
                    {m.label}
                  </option>
                ))}
              </select>
            </Field>

            <div className="space-y-1.5">
              <p className="flex items-baseline justify-between px-1 text-sm font-semibold">
                Winner
                <span className="text-xs font-normal text-muted">
                  {yetToWin} {yetToWin === 1 ? "member hasn't" : "members haven't"} won yet
                </span>
              </p>
              {winner && !picking ? (
                <SelectedWinner member={winner} onChange={() => setPicking(true)} />
              ) : (
                <WinnerPicker
                  members={winners}
                  query={query}
                  onQuery={setQuery}
                  selectedId={winnerId}
                  onPick={(id) => {
                    setWinnerId(id);
                    setPicking(false);
                    clearError("winnerMembershipId");
                  }}
                />
              )}
              {error?.field === "winnerMembershipId" && <p className="px-1 text-xs font-semibold text-overdue">{error.message}</p>}
              {winner && winner.overdueAmount > 0 && (
                <p className="flex gap-2 rounded-2xl bg-amber-400/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    {winner.name.split(" ")[0]} has <b className="tabular">{formatINR(winner.overdueAmount)}</b> overdue. If you deduct it from the
                    prize, lower the prize below and mention it in the notes.
                  </span>
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Discount (bid)" htmlFor="auction-bid" error={error?.field === "bidDiscount" ? error.message : undefined}>
                <RupeeInput id="auction-bid" value={bid} onChange={changeBid} placeholder="0" aria-invalid={error?.field === "bidDiscount"} />
              </Field>
              <Field label="Prize paid" htmlFor="auction-prize" error={error?.field === "prizeAmountPaid" ? error.message : undefined}>
                <RupeeInput
                  id="auction-prize"
                  value={prize}
                  onChange={(v) => {
                    clearError("prizeAmountPaid");
                    setPrize(v);
                    setPrizeEdited(true);
                  }}
                  aria-invalid={error?.field === "prizeAmountPaid"}
                />
              </Field>
            </div>
            {suggested !== null && (
              <div className="-mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[11px] text-muted">
                <span className="tabular">
                  Chit {formatINR(group.chitValue)} − discount {formatINR(bid ?? 0)} = <b className="text-fg">{formatINR(suggested)}</b>
                </span>
                {prize !== null && prize !== suggested && (
                  <button
                    type="button"
                    onClick={() => {
                      clearError("prizeAmountPaid");
                      setPrize(suggested);
                      setPrizeEdited(false);
                    }}
                    className="font-bold text-brand-2"
                  >
                    Use {formatINR(suggested)}
                  </button>
                )}
              </div>
            )}
            {split && (
              <dl className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-2xl bg-fg/[0.04] p-2.5">
                  <dt className="text-muted">Commission ({group.commissionPercent}%)</dt>
                  <dd className="tabular text-sm font-bold">{formatINR(split.commission)}</dd>
                </div>
                <div className="rounded-2xl bg-paid-bg p-2.5">
                  <dt className="text-muted">Dividend each</dt>
                  <dd className="tabular text-sm font-bold text-paid">{formatINR(split.dividend)}</dd>
                </div>
                <div className="rounded-2xl bg-fg/[0.04] p-2.5">
                  <dt className="text-muted">Month {month} installment</dt>
                  <dd className="tabular text-sm font-bold">{formatINR(split.installment)}</dd>
                </div>
              </dl>
            )}

            <Field label="Auction date" htmlFor="auction-date" error={error?.field === "auctionDate" ? error.message : undefined}>
              <input
                id="auction-date"
                type="date"
                value={date}
                max={today}
                onChange={(e) => {
                  clearError("auctionDate");
                  setDate(e.target.value);
                }}
                className={cn(inputClass, "[color-scheme:light] dark:[color-scheme:dark]")}
              />
            </Field>

            <Field label="Notes (optional)" htmlFor="auction-notes">
              <textarea
                id="auction-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={500}
                rows={2}
                placeholder="e.g. ₹5,000 dues deducted from the prize"
                className={cn(inputClass, "h-auto resize-none py-3")}
              />
            </Field>

            {error && !error.field && <p className="rounded-2xl bg-overdue-bg px-3 py-2 text-sm font-semibold text-overdue">{error.message}</p>}

            <Button size="lg" className="w-full" onClick={save} disabled={pending || !ready}>
              {pending && !confirmDelete ? <Loader2 className="h-5 w-5 animate-spin" /> : <Gavel className="h-5 w-5" />}
              {!winner ? "Choose the winner" : bid === null ? "Enter the discount" : editing ? "Save changes" : `Save Month ${month} result`}
            </Button>

            {editing && (
              <div className="space-y-2 rounded-3xl border border-line p-4">
                <p className="text-sm font-bold">Wrong entry?</p>
                <p className="text-xs text-muted">
                  Deleting removes the Month {editing.monthNo} result and lets {editing.winnerName} win again.
                </p>
                <Button
                  variant={confirmDelete ? "danger" : "glass"}
                  size="lg"
                  className="w-full"
                  disabled={pending}
                  onClick={() => (confirmDelete ? remove() : setConfirmDelete(true))}
                >
                  {pending && confirmDelete ? <Loader2 className="h-5 w-5 animate-spin" /> : <Trash2 className="h-5 w-5" />}
                  {confirmDelete ? "Tap again to delete" : "Delete this result"}
                </Button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </BottomSheet>
  );
}

function TicketBadge({ ticketNo, className }: { ticketNo: number; className?: string }) {
  return (
    <span className={cn("tabular grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-fg/[0.06] text-xs font-extrabold", className)}>
      #{ticketNo}
    </span>
  );
}

function SelectedWinner({ member, onChange }: { member: AuctionMember; onChange: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-amber-400/50 bg-amber-400/10 p-2.5">
      <TicketBadge ticketNo={member.ticketNo} className="bg-gradient-to-br from-amber-400 to-orange-500 text-white" />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 truncate text-sm font-bold">
          <Trophy className="h-3.5 w-3.5 shrink-0 text-amber-500" /> {member.name}
        </p>
        <p className="text-xs text-muted">{formatPhone(member.phone)}</p>
      </div>
      <Button type="button" variant="ghost" size="sm" onClick={onChange}>
        Change
      </Button>
    </div>
  );
}

function matches(m: AuctionMember, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  // "12" or "#12" → ticket number; longer numbers → phone.
  const digits = q.replace(/\D/g, "");
  if (digits && !/[a-z]/.test(q)) {
    return String(m.ticketNo) === digits || (digits.length >= 3 && m.phone.includes(digits));
  }
  return q.split(/\s+/).every((word) => m.name.toLowerCase().includes(word));
}

function WinnerPicker({
  members,
  query,
  onQuery,
  selectedId,
  onPick,
}: {
  members: AuctionMember[];
  query: string;
  onQuery: (q: string) => void;
  selectedId: string | null;
  onPick: (id: string) => void;
}) {
  const shown = members.filter((m) => matches(m, query));
  if (members.length === 0) {
    return <p className="rounded-2xl bg-fg/[0.04] px-3 py-3 text-sm text-muted">Every member has already won an auction.</p>;
  }
  return (
    <div className="rounded-2xl border border-line p-1.5">
      {members.length > 6 && (
        <Input
          icon={Search}
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder="Name, phone or ticket no."
          aria-label="Search members"
          className="h-11 border-transparent bg-fg/[0.05]"
          autoComplete="off"
        />
      )}
      <ul role="radiogroup" aria-label="Winner" data-vaul-no-drag className="mt-1 max-h-60 overflow-y-auto overscroll-contain">
        {shown.map((m) => (
          <li key={m.membershipId}>
            <button
              type="button"
              role="radio"
              aria-checked={selectedId === m.membershipId}
              onClick={() => onPick(m.membershipId)}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl px-1.5 py-1.5 text-left transition hover:bg-fg/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selectedId === m.membershipId && "bg-amber-400/10",
              )}
            >
              <TicketBadge ticketNo={m.ticketNo} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold">{m.name}</span>
                <span className="block text-xs text-muted">{formatPhone(m.phone)}</span>
              </span>
              {m.overdueAmount > 0 && (
                <span className="tabular shrink-0 rounded-full bg-overdue-bg px-2 py-0.5 text-[10px] font-bold text-overdue">
                  {formatINRCompact(m.overdueAmount)} overdue
                </span>
              )}
              {selectedId === m.membershipId && <Check className="h-4 w-4 shrink-0 text-amber-500" />}
            </button>
          </li>
        ))}
        {shown.length === 0 && <li className="px-2 py-4 text-center text-sm text-muted">No member matches &ldquo;{query}&rdquo;</li>}
      </ul>
    </div>
  );
}

/** Trophy with a small burst of sparks, then the result. */
function WinnerCelebration({ saved }: { saved: Saved }) {
  return (
    <div className="flex flex-col items-center text-center">
      <div className="relative grid h-24 w-24 place-items-center">
        {Array.from({ length: 10 }, (_, i) => {
          const angle = (i / 10) * Math.PI * 2;
          return (
            <motion.span
              key={i}
              aria-hidden
              initial={{ x: 0, y: 0, scale: 0, opacity: 1 }}
              animate={{ x: Math.cos(angle) * 58, y: Math.sin(angle) * 58, scale: 1, opacity: 0 }}
              transition={{ duration: 0.9, delay: 0.15, ease: "easeOut" }}
              className={cn("absolute h-2.5 w-2.5 rounded-full", i % 2 ? "bg-amber-400" : "bg-pink-500")}
            />
          );
        })}
        <motion.span
          initial={{ scale: 0.3, rotate: -25, opacity: 0 }}
          animate={{ scale: 1, rotate: 0, opacity: 1 }}
          transition={{ type: "spring", stiffness: 280, damping: 12 }}
          className="grid h-20 w-20 place-items-center rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-xl shadow-amber-500/40"
        >
          <Trophy className="h-10 w-10" />
        </motion.span>
      </div>
      <p className="mt-2 text-xl font-extrabold tracking-tight">{saved.winnerName} wins!</p>
      <p className="text-sm text-muted">
        {saved.monthLabel} · Ticket #{saved.ticketNo}
      </p>
      <dl className="mt-4 grid w-full grid-cols-3 gap-2 text-xs">
        <div className="rounded-2xl bg-fg/[0.04] p-2.5">
          <dt className="text-muted">Discount</dt>
          <dd className="tabular text-sm font-bold">{formatINR(saved.bidDiscount)}</dd>
        </div>
        <div className="rounded-2xl bg-paid-bg p-2.5">
          <dt className="text-muted">Prize</dt>
          <dd className="tabular text-sm font-bold text-paid">{formatINR(saved.prizeAmountPaid)}</dd>
        </div>
        <div className="rounded-2xl bg-fg/[0.04] p-2.5">
          <dt className="text-muted">Date</dt>
          <dd className="tabular text-sm font-bold">{formatDate(saved.auctionDate)}</dd>
        </div>
      </dl>
    </div>
  );
}
