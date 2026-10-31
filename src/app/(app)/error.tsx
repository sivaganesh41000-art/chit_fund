"use client";

import { CloudOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

/** Shown when the data layer fails (database down or bad connection string). */
export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <EmptyState
      icon={CloudOff}
      title="Couldn't load your data"
      description="The app could not reach the database. Check your internet connection and DATABASE_URL, then try again."
      action={<Button onClick={reset}>Try again</Button>}
    />
  );
}
