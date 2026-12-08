import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pin the project root so a stray lockfile in a parent folder can't confuse the build.
  outputFileTracingRoot: path.join(__dirname),
  // Lets a second server (e.g. a demo-data dev server) build into its own folder
  // without overwriting the main build: NEXT_DIST_DIR=.next-demo npx next dev -p 3001
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Browser protections on every response (HTTPS + HSTS come from Vercel itself).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // No other site may show the app inside a frame (stops click-jacking).
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          // A light CSP that can't break Next.js scripts: no framing by other sites, no
          // <base> or form hijacking, no plugins.
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Links to other sites (WhatsApp, Google) don't learn which page you were on.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Device features the app never uses. Web Share (export) stays allowed.
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
        ],
      },
    ];
  },
  experimental: {
    // Keep a visited screen for a few seconds so jumping back and forth between tabs is instant.
    // Saving anything (a payment, a customer…) still clears it, so you never see stale numbers.
    staleTimes: { dynamic: 20, static: 180 },
  },
};

export default nextConfig;
