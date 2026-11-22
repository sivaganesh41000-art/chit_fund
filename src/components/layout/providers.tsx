"use client";

import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
      {children}
      {/* Bottom, just above the menu bar, so messages never cover the top bar. */}
      <Toaster
        position="bottom-center"
        offset={{ bottom: "calc(env(safe-area-inset-bottom) + 92px)" }}
        mobileOffset={{ bottom: "calc(env(safe-area-inset-bottom) + 92px)" }}
        richColors
        theme="system"
        toastOptions={{ style: { borderRadius: "1rem", fontFamily: "var(--font-manrope), system-ui, sans-serif", fontWeight: 600 } }}
      />
    </ThemeProvider>
  );
}
