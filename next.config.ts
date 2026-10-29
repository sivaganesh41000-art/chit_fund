import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pin the project root so a stray lockfile in a parent folder can't confuse the build.
  outputFileTracingRoot: path.join(__dirname),
  // Lets a second server (e.g. a demo-data dev server) build into its own folder
  // without overwriting the main build: NEXT_DIST_DIR=.next-demo npx next dev -p 3001
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
