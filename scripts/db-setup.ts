/**
 * Creates the app's tables and fields in your Airtable base (safe to re-run:
 * it only adds what is missing and never deletes or changes existing fields).
 *
 *   npm run db:setup
 *
 * Needs AIRTABLE_TOKEN (scopes: data.records:read, data.records:write,
 * schema.bases:read, schema.bases:write) and AIRTABLE_BASE_ID in .env.local.
 */
import { loadEnvConfig } from "@next/env";
import { SCHEMA, type FieldSpec } from "@/lib/db/schema";

loadEnvConfig(process.cwd());

const token = process.env.AIRTABLE_TOKEN;
const baseId = process.env.AIRTABLE_BASE_ID;

interface ApiField {
  id: string;
  name: string;
  type: string;
}
interface ApiTable {
  id: string;
  name: string;
  fields: ApiField[];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function meta<T>(path: string, init?: { method: string; body: unknown }): Promise<T> {
  await sleep(250); // stay under 5 requests/second
  const res = await fetch(`https://api.airtable.com/v0/meta/bases/${baseId}${path}`, {
    method: init?.method ?? "GET",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: init ? JSON.stringify(init.body) : undefined,
  });
  const body = (await res.json().catch(() => ({}))) as { error?: unknown };
  if (!res.ok) throw new Error(`Airtable ${res.status}: ${JSON.stringify(body.error ?? body)}`);
  return body as T;
}

function toApiField(spec: FieldSpec, tables: Map<string, ApiTable>) {
  if (spec.type === "multipleRecordLinks") {
    const target = tables.get(spec.linksTo);
    if (!target) throw new Error(`Table ${spec.linksTo} must exist before linking to it`);
    return { name: spec.name, type: spec.type, options: { linkedTableId: target.id } };
  }
  return spec;
}

async function main() {
  if (!token || !baseId) {
    console.error("✗ Set AIRTABLE_TOKEN and AIRTABLE_BASE_ID in .env.local first (see .env.example).");
    process.exit(1);
  }

  const { tables } = await meta<{ tables: ApiTable[] }>("/tables");
  const byName = new Map(tables.map((t) => [t.name, t]));

  // Pass 1: create missing tables with their plain fields (links need the other tables first).
  for (const spec of SCHEMA) {
    if (byName.has(spec.name)) continue;
    const fields = spec.fields.filter((f) => f.type !== "multipleRecordLinks");
    const created = await meta<ApiTable>("/tables", { method: "POST", body: { name: spec.name, fields } });
    byName.set(spec.name, created);
    console.log(`+ table ${spec.name}`);
  }

  // Pass 2: add any missing fields (including links) to every table.
  for (const spec of SCHEMA) {
    const table = byName.get(spec.name)!;
    const existing = new Map(table.fields.map((f) => [f.name, f]));
    for (const field of spec.fields) {
      const found = existing.get(field.name);
      if (found) {
        if (found.type !== field.type) {
          console.warn(`! ${spec.name}.${field.name} is "${found.type}" but the app expects "${field.type}"`);
        }
        continue;
      }
      const created = await meta<ApiField>(`/tables/${table.id}/fields`, {
        method: "POST",
        body: toApiField(field, byName),
      });
      table.fields.push(created);
      console.log(`+ field ${spec.name}.${field.name}`);
    }
  }

  console.log("✓ Airtable base is ready. Next: npm run db:seed (optional demo data).");
}

main().catch((error) => {
  console.error("✗", error instanceof Error ? error.message : error);
  console.error("  Check the token's scopes (schema.bases:read/write) and that it has access to this base.");
  process.exit(1);
});
