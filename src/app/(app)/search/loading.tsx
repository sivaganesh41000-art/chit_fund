import { ListPageSkeleton } from "@/components/ui/page-skeletons";

/** Shown right away while this screen's data loads. */
export default function Loading() {
  return <ListPageSkeleton rows={7} />;
}
