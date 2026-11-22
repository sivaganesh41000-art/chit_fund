import { cn } from "@/lib/utils";

/** Brand mark: a bold "C" with a small blue dot in its opening, no tile behind it. */
export function AppLogo({ className }: { className?: string }) {
  return (
    <span className={cn("grid h-10 w-10 place-items-center text-[var(--logo)]", className)}>
      <svg viewBox="0 0 32 32" className="h-full w-full" aria-hidden>
        <path d="M 25 7.5 A 11.5 11.5 0 1 0 25 24.5" fill="none" stroke="currentColor" strokeWidth="5.6" strokeLinecap="round" />
        <circle cx="25" cy="16" r="2.9" style={{ fill: "var(--logo-dot)" }} />
      </svg>
    </span>
  );
}
