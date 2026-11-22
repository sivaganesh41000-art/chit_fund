import { ShieldCheck } from "lucide-react";
import { redirect } from "next/navigation";
import { AppLogo } from "@/components/layout/app-logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { getSession } from "@/lib/auth/session";
import { safeNextPath } from "@/lib/auth/token";
import { databaseMode } from "@/lib/db";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; expired?: string }>;
}) {
  const { next, expired } = await searchParams;
  const nextPath = safeNextPath(next);
  if (await getSession()) redirect(nextPath);
  const demo = databaseMode() === "demo";

  return (
    <main className="relative flex min-h-dvh flex-col overflow-hidden px-6 pb-8 pt-safe">
      {/* Two soft waves across the top */}
      <svg
        className="pointer-events-none absolute inset-x-0 top-0 h-56 w-full text-indigo-200 dark:text-indigo-900/60"
        viewBox="0 0 375 230"
        preserveAspectRatio="none"
        aria-hidden
      >
        <path d="M0 120c60-40 110 30 190-6s130-50 185-20V0H0z" fill="currentColor" opacity="0.7" />
        <path d="M0 70c70-30 120 20 200-4s120-30 175-8V0H0z" fill="currentColor" />
      </svg>

      <div className="relative flex justify-end pt-3">
        <ThemeToggle />
      </div>

      <div className="relative mx-auto flex w-full max-w-sm flex-1 flex-col pt-4">
        <AppLogo className="-ml-1 h-20 w-20" />
        <h1 className="mt-3 text-[38px] font-bold leading-[1.05]">
          Welcome back to
          <br />
          ChitFund
        </h1>
        <p className="mt-3 max-w-[26ch] text-sm font-medium leading-relaxed text-muted">
          Your groups, auctions and collections, all in one calm place.
        </p>

        <div className="mt-auto pt-10">
          <LoginForm next={nextPath} expired={expired === "1"} />

          <p className="mt-5 flex items-center justify-center gap-1.5 text-xs text-muted">
            <ShieldCheck className="h-4 w-4 text-paid" />
            Passwords are encrypted · sessions stay on this device
          </p>
          {demo && (
            <p className="mt-3 text-center text-xs font-semibold text-partial">
              Demo mode — sign-in details are in src/lib/db/seed.ts
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
