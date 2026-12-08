import type { Filter } from "./driver";
import { SCHEMA, type FieldSpec } from "./schema";

/**
 * Postgres layout derived from SCHEMA: one table per app table, one column per field,
 * keeping the app's names (quoted, so "GroupName" stays "GroupName"). Each table also
 * has `id` (the record id the app sees) and `_seq`, which keeps insertion order the
 * way Airtable did when no sort is given.
 */

export type ColumnType = "text" | "integer" | "double precision" | "date" | "timestamptz" | "boolean" | "text[]";

export function columnType(spec: FieldSpec): ColumnType {
  switch (spec.type) {
    case "number":
      return spec.options.precision > 0 ? "double precision" : "integer";
    case "currency":
      return "double precision";
    case "date":
      return "date";
    case "dateTime":
      return "timestamptz";
    case "checkbox":
      return "boolean";
    case "multipleRecordLinks":
      return "text[]";
    default:
      return "text";
  }
}

/** Column types per table, for casting parameters and normalising values. */
export const COLUMNS: ReadonlyMap<string, ReadonlyMap<string, ColumnType>> = new Map(
  SCHEMA.map((t) => [t.name, new Map(t.fields.map((f) => [f.name, columnType(f)]))]),
);

export function ident(name: string) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error(`Invalid identifier: ${name}`);
  return `"${name}"`;
}

/** Idempotent DDL for the whole schema (`npm run db:setup` runs it). */
export function schemaDDL(): string[] {
  const statements: string[] = [];
  for (const table of SCHEMA) {
    const t = ident(table.name);
    statements.push(
      `CREATE TABLE IF NOT EXISTS ${t} (id text PRIMARY KEY DEFAULT ('rec' || replace(gen_random_uuid()::text, '-', '')), "_seq" bigint GENERATED ALWAYS AS IDENTITY)`,
    );
    for (const field of table.fields) {
      const type = columnType(field);
      const extra = type === "boolean" ? " NOT NULL DEFAULT false" : "";
      statements.push(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS ${ident(field.name)} ${type}${extra}`);
      // Lookups filter on the plain-text id columns and keys, so index them.
      if (type === "text" && /(Id|Key)$/.test(field.name)) {
        statements.push(
          `CREATE INDEX IF NOT EXISTS ${ident(`${table.name}_${field.name}_idx`)} ON ${t} (${ident(field.name)})`,
        );
      }
    }
    // Supabase exposes the public schema through its REST API; with RLS on and no
    // policies, only the server's database role (which bypasses RLS) can read it.
    statements.push(`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY`);
  }
  // Two payments must never share a receipt number (recordPayment retries on a clash).
  statements.push(`CREATE UNIQUE INDEX IF NOT EXISTS "Payments_ReceiptNo_key" ON "Payments" ("ReceiptNo")`);
  // Belt and braces: the app never uses Supabase's REST API, so its roles (`anon`,
  // `authenticated`) get no rights at all, including TRUNCATE, which RLS doesn't cover.
  // Default privileges keep future tables closed too. Skipped on plain Postgres.
  const tables = SCHEMA.map((table) => ident(table.name)).join(", ");
  statements.push(`DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE ${tables} FROM anon, authenticated;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
  END IF;
END $$`);
  statements.push(appRoleDDL());
  return statements;
}

/**
 * The login the running app uses (`npm run db:app-role` creates it). It may read and
 * write rows in the app's tables and nothing else: no TRUNCATE, no schema changes, no
 * bypassing RLS. RLS lets only this role (and the admin) see rows.
 */
export const APP_DB_ROLE = "chitfund_app";

/** Rights and RLS policies for APP_DB_ROLE (does nothing until that role exists). */
export function appRoleDDL() {
  const role = ident(APP_DB_ROLE);
  const tables = SCHEMA.map((table) => ident(table.name)).join(", ");
  const policies = SCHEMA.map(
    (table) => `    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = '${table.name}' AND policyname = 'app_rows') THEN
      CREATE POLICY app_rows ON ${ident(table.name)} FOR ALL TO ${role} USING (true) WITH CHECK (true);
    END IF;`,
  ).join("\n");
  return `DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${APP_DB_ROLE}') THEN
    GRANT USAGE ON SCHEMA public TO ${role};
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE ${tables} TO ${role};
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${role};
${policies}
  END IF;
END $$`;
}

/** Compile a portable Filter into a SQL condition, appending its parameters to `params`. */
export function toWhere(table: string, filter: Filter, params: unknown[]): string {
  const columns = COLUMNS.get(table);
  const typeOf = (field: string) => {
    const type = columns?.get(field);
    if (!type) throw new Error(`Unknown field ${table}.${field}`);
    return type;
  };
  const param = (value: unknown, type: ColumnType) => {
    params.push(value);
    return `$${params.length}::${type}`;
  };

  if ("and" in filter) {
    if (filter.and.length === 0) return "TRUE";
    return `(${filter.and.map((f) => toWhere(table, f, params)).join(" AND ")})`;
  }
  if ("or" in filter) {
    if (filter.or.length === 0) return "FALSE";
    return `(${filter.or.map((f) => toWhere(table, f, params)).join(" OR ")})`;
  }
  const col = ident(filter.field);
  const type = typeOf(filter.field);
  if ("eq" in filter) {
    // Missing values count as false, like an unchecked Airtable checkbox.
    if (typeof filter.eq === "boolean") return filter.eq ? `${col} IS TRUE` : `${col} IS NOT TRUE`;
    return `${col} = ${param(filter.eq, type)}`;
  }
  if ("digitsEq" in filter) {
    return `regexp_replace(coalesce(${col}, ''), '[^0-9]', '', 'g') = ${param(filter.digitsEq.replace(/\D/g, ""), "text")}`;
  }
  if ("in" in filter) {
    if (filter.in.length === 0) return "FALSE";
    return `${col} = ANY(${param(filter.in, `${type}[]` as ColumnType)})`;
  }
  // Ranges compare calendar days; timestamps use their UTC date, as the memory driver does.
  const day = type === "timestamptz" ? `(${col} AT TIME ZONE 'UTC')::date` : `${col}::date`;
  const parts: string[] = [];
  if (filter.from) parts.push(`${day} >= ${param(filter.from, "date")}`);
  if (filter.to) parts.push(`${day} <= ${param(filter.to, "date")}`);
  if (parts.length === 0) return "TRUE";
  return parts.length === 1 ? parts[0]! : `(${parts.join(" AND ")})`;
}
