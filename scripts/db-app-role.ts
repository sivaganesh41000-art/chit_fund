/**
 * Creates the app's own database login, chitfund_app, or gives it a new password if it
 * already exists. That login can read and write rows in the app's tables and nothing
 * else, so a leaked DATABASE_URL can't drop tables, wipe them with TRUNCATE or get round RLS.
 *
 *   npm run db:app-role
 *
 * Needs the admin ("postgres") connection string: DATABASE_ADMIN_URL, or DATABASE_URL
 * while that is still the admin. When the new login works, it updates .env.local:
 *   DATABASE_ADMIN_URL = the admin string (used only by `npm run db:setup`)
 *   DATABASE_URL       = the new chitfund_app string (used by the app)
 * The old file is kept as .env.local.before-app-role. No password is ever printed, and
 * the database only receives a hash of it (so it can't show up in database logs).
 *
 * Afterwards, put the new DATABASE_URL into Vercel (Production) and redeploy.
 */
import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import postgres from "postgres";
import { APP_DB_ROLE, appRoleDDL } from "@/lib/db/sql";

loadEnvConfig(process.cwd());

/** The SCRAM-SHA-256 verifier Postgres stores for a password (the password itself never leaves this computer). */
function scramVerifier(password: string) {
  const salt = randomBytes(16);
  const iterations = 4096;
  const salted = pbkdf2Sync(password, salt, iterations, 32, "sha256");
  const clientKey = createHmac("sha256", salted).update("Client Key").digest();
  const storedKey = createHash("sha256").update(clientKey).digest();
  const serverKey = createHmac("sha256", salted).update("Server Key").digest();
  return `SCRAM-SHA-256$${iterations}:${salt.toString("base64")}$${storedKey.toString("base64")}:${serverKey.toString("base64")}`;
}

/** Same host and database as the admin string, signed in as the app role. */
function appConnectionString(adminUrl: string, password: string) {
  const url = new URL(adminUrl);
  const user = decodeURIComponent(url.username);
  const dot = user.indexOf(".");
  // Supabase's pooler expects "<role>.<project-ref>"; a direct connection just "<role>".
  url.username = dot >= 0 ? `${APP_DB_ROLE}${user.slice(dot)}` : APP_DB_ROLE;
  url.password = password;
  return url.toString();
}

function connect(url: string) {
  const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url);
  return postgres(url, { prepare: false, ssl: local || /sslmode=/.test(url) ? undefined : "require", max: 1, onnotice: () => {} });
}

function setEnv(file: string, values: Record<string, string>) {
  const text = readFileSync(file, "utf8");
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  for (const [key, value] of Object.entries(values)) {
    const i = lines.findIndex((l) => l.startsWith(`${key}=`));
    if (i >= 0) lines[i] = `${key}=${value}`;
    else lines.splice(lines.findIndex((l) => l.startsWith("DATABASE_URL=")) + 1, 0, `${key}=${value}`);
  }
  writeFileSync(file, lines.join(eol));
}

async function main() {
  const adminUrl = process.env.DATABASE_ADMIN_URL || process.env.DATABASE_URL;
  if (!adminUrl) throw new Error("Set DATABASE_URL (the Supabase \"postgres\" connection string) in .env.local first.");

  const admin = connect(adminUrl);
  const password = randomBytes(32).toString("hex");
  try {
    const [me] = await admin`select current_user as name, (select rolcreaterole from pg_roles where rolname = current_user) as can_create`;
    if (!me?.can_create || me.name === APP_DB_ROLE) {
      throw new Error("This needs the admin (\"postgres\") connection string. Set DATABASE_ADMIN_URL in .env.local.");
    }
    const [{ exists }] = await admin`select exists(select 1 from pg_roles where rolname = ${APP_DB_ROLE}) as exists`;
    const attributes = "LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION NOINHERIT CONNECTION LIMIT 40";
    await admin.unsafe(`${exists ? "ALTER" : "CREATE"} ROLE "${APP_DB_ROLE}" WITH ${attributes} PASSWORD '${scramVerifier(password)}'`);
    await admin.unsafe(appRoleDDL());
    console.log(`✓ ${exists ? "Gave a new password to" : "Created"} the ${APP_DB_ROLE} login and its table rights`);
  } finally {
    await admin.end({ timeout: 5 });
  }

  // Check the new login before touching .env.local (the pooler can take a moment to see a new role).
  const appUrl = appConnectionString(adminUrl, password);
  let lastError: unknown;
  for (let attempt = 1; attempt <= 6; attempt++) {
    const app = connect(appUrl);
    try {
      const [check] = await app`select current_user as name,
        (select count(*) from "Groups")::int as groups,
        has_table_privilege('"Payments"', 'TRUNCATE') as can_truncate,
        has_table_privilege('"Payments"', 'DELETE') as can_delete`;
      if (check!.name !== APP_DB_ROLE || check!.can_truncate || !check!.can_delete) {
        throw new Error(`Unexpected rights for ${check!.name}`);
      }
      console.log(`✓ Signed in as ${APP_DB_ROLE}: sees ${check!.groups} group(s), can't TRUNCATE`);
      lastError = undefined;
      break;
    } catch (error) {
      lastError = error;
      await new Promise((r) => setTimeout(r, 5000));
    } finally {
      await app.end({ timeout: 5 });
    }
  }
  if (lastError) throw new Error(`The new login didn't work, so .env.local was left alone: ${(lastError as Error).message}`);

  const envFile = path.join(process.cwd(), ".env.local");
  if (existsSync(envFile)) {
    copyFileSync(envFile, `${envFile}.before-app-role`);
    setEnv(envFile, { DATABASE_ADMIN_URL: adminUrl, DATABASE_URL: appUrl });
    console.log("✓ .env.local updated (old copy: .env.local.before-app-role)");
  }
  console.log("Next: put the new DATABASE_URL into Vercel (Production) and redeploy.");
}

main().catch((error) => {
  console.error("✗", error instanceof Error ? error.message : error);
  process.exit(1);
});
