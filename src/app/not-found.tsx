import { NotFoundScreen } from "@/components/features/not-found-screen";

export const metadata = { title: "Not found" };

/** Addresses that match no page at all. Shown full screen, outside the app shell. */
export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center bg-bg text-fg">
      <NotFoundScreen />
    </main>
  );
}
