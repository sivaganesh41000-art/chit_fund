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
    <main className="relative flex min-h-dvh flex-col overflow-hidden px-5 pb-8 pt-safe">
      {/* Extra glow behind the logo */}
      <div className="pointer-events-none absolute -left-24 top-10 h-72 w-72 rounded-full bg-indigo-500/25 blur-3xl" aria-hidden />
      <div className="pointer-events-none absolute -right-20 top-48 h-64 w-64 rounded-full bg-pink-500/20 blur-3xl" aria-hidden />

      <div className="flex justify-end pt-3">
        <ThemeToggle />
      </div>

      <div className="relative mx-auto flex w-full max-w-sm flex-1 flex-col justify-center">
        <div className="mb-8 text-center">
          <div className="relative mx-auto mb-5 w-fit">
            <div className="absolute inset-0 rounded-[1.4rem] bg-brand opacity-60 blur-2xl" aria-hidden />
            <AppLogo className="relative h-[72px] w-[72px] rounded-[1.4rem]" />
          </div>
          <h1 className="text-[28px] font-extrabold leading-tight tracking-tight">
            Welcome to Chit<span className="text-brand">Fund</span> Pro
          </h1>
          <p className="mt-1.5 text-sm text-muted">Sign in to manage your groups and collections</p>
        </div>

        <LoginForm next={nextPath} expired={expired === "1"} />

        <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-muted">
          <ShieldCheck className="h-4 w-4 text-paid" />
          Passwords are encrypted · sessions stay on this device
        </p>
        {demo && (
          <p className="mt-3 text-center text-xs font-semibold text-partial">
            Demo mode — sign-in details are in src/lib/db/seed.ts
          </p>
        )}
      </div>
    </main>
  );
}
