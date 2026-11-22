import { Skeleton } from "@/components/ui/skeleton";

/** Placeholder for a screen that is a list: an optional header card, a search/filter bar and rows. */
export function ListPageSkeleton({ hero = false, filter = true, rows = 6 }: { hero?: boolean; filter?: boolean; rows?: number }) {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading">
      {hero && <Skeleton className="h-32 rounded-[1.75rem]" />}
      {filter && <Skeleton className="h-12 rounded-2xl" />}
      <div className="space-y-2.5">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-[72px] rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
