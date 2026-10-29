import { cn, initials } from "@/lib/utils";

const tints = [
  "from-indigo-500 to-violet-500",
  "from-pink-500 to-rose-500",
  "from-emerald-500 to-teal-500",
  "from-amber-500 to-orange-500",
  "from-sky-500 to-cyan-500",
];

/** Initials on a gradient picked from the name, so each person keeps the same colour. */
export function UserAvatar({ name, className }: { name: string; className?: string }) {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span
      className={cn(
        "grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-sm font-bold text-white",
        tints[hash % tints.length],
        className,
      )}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}
