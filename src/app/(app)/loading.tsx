import { Skeleton } from "@/components/ui/skeleton";

/** Skeleton shown while a screen's Airtable data loads. */
export default function Loading() {
  return (
    <div className="space-y-7" aria-busy="true" aria-label="Loading">
      <div className="space-y-2 px-1">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-7 w-64" />
      </div>
      <Skeleton className="h-48 rounded-[1.75rem]" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-32 rounded-3xl" />
        ))}
      </div>
      <Skeleton className="h-56 rounded-3xl" />
    </div>
  );
}
