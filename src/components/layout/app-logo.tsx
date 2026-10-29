import { cn } from "@/lib/utils";

/** Brand mark: a ring of members around the pot — same artwork as the app icon. */
export function AppLogo({ className }: { className?: string }) {
  const dots = Array.from({ length: 10 }, (_, i) => {
    const angle = (i / 10) * Math.PI * 2 - Math.PI / 2;
    return { cx: 16 + Math.cos(angle) * 9.5, cy: 16 + Math.sin(angle) * 9.5 };
  });
  return (
    <span
      className={cn(
        "grid h-9 w-9 place-items-center rounded-xl bg-brand shadow-lg shadow-violet-500/30",
        className,
      )}
    >
      <svg viewBox="0 0 32 32" className="h-[70%] w-[70%]" aria-hidden>
        {dots.map((d, i) => (
          <circle key={i} cx={d.cx} cy={d.cy} r={1.9} fill="white" opacity={i === 0 ? 1 : 0.85} />
        ))}
        <circle cx="16" cy="16" r="4.6" fill="white" />
      </svg>
    </span>
  );
}
