/**
 * Starts a second copy of the app on built-in demo data (5 groups, 120 customers, payments,
 * auctions), for showing the app without touching the real Airtable base.
 *
 *   npm run demo            # http://127.0.0.1:3001
 *   npm run demo -- 3005    # another port
 *
 * Demo data lives in memory: changes are fine to make and vanish when it stops (Ctrl+C).
 * Sign in with the SEED_* logins from .env.local. Open 127.0.0.1 (not localhost) so its
 * sign-in cookie doesn't replace the real app's on localhost:3000.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const port = process.argv[2] || "3001";
const next = createRequire(import.meta.url).resolve("next/dist/bin/next");

// Empty Airtable keys switch the app to demo data (Next.js keeps an empty value instead of
// reading .env.local's). Setting them here works the same on Windows, macOS and Linux.
const env = { ...process.env, AIRTABLE_TOKEN: "", AIRTABLE_BASE_ID: "", NEXT_DIST_DIR: ".next-demo" };

console.log(`Demo data at http://127.0.0.1:${port} (your real Airtable data is not used)`);
console.log(`If it says the port is in use, pick another: npm run demo -- 3005`);
const child = spawn(process.execPath, [next, "dev", "-p", port], { env, stdio: "inherit" });
child.on("exit", (code) => process.exit(code ?? 0));
