import postgres from "postgres";
import { chunk, type Driver, type FieldValue, type Fields, type SelectOptions, type StoredRecord } from "./driver";
import { COLUMNS, ident, toWhere, type ColumnType } from "./sql";

/** Rows per INSERT: keeps each statement small (Postgres allows at most 65,535 parameters). */
const WRITE_BATCH = 100;

/** Read a column back the way Airtable returned it: dates as "YYYY-MM-DD", timestamps as ISO strings. */
function selectExpr(name: string, type: ColumnType) {
  const col = ident(name);
  if (type === "date") return `to_char(${col}, 'YYYY-MM-DD') AS ${col}`;
  if (type === "timestamptz") return `to_char(${col} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS ${col}`;
  return col;
}

/** Repositories treat missing, "", false and [] alike (Airtable left them out), so drop them. */
function isEmpty(value: unknown) {
  return value === undefined || value === null || value === "" || value === false || (Array.isArray(value) && value.length === 0);
}

function toStored<F extends Fields>(row: Record<string, unknown>): StoredRecord<F> {
  const fields: Fields = {};
  for (const [key, value] of Object.entries(row)) {
    if (key === "id" || isEmpty(value)) continue;
    fields[key] = value as FieldValue;
  }
  return { id: row.id as string, fields: fields as F };
}

/** Value to write: empty means NULL, except checkboxes, which are stored as false. */
function toParam(value: FieldValue, type: ColumnType) {
  if (type === "boolean") return value === true;
  return isEmpty(value) ? null : value;
}

function notFound(table: string, id: string) {
  return Object.assign(new Error(`Record ${id} not found in ${table}`), { statusCode: 404 });
}

/**
 * Postgres (e.g. Supabase) through the `postgres` package. Tables come from
 * `npm run db:setup`; see sql.ts for the layout.
 */
export class PostgresDriver implements Driver {
  readonly kind = "postgres" as const;
  private readonly sql: postgres.Sql;
  /** Set on the driver handed to a transaction's callback. */
  private readonly inTransaction: boolean;

  constructor(url: string | postgres.TransactionSql) {
    if (typeof url !== "string") {
      this.sql = url;
      this.inTransaction = true;
      return;
    }
    this.inTransaction = false;
    const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url);
    this.sql = postgres(url, {
      // Supabase's transaction pooler (port 6543) does not support prepared statements.
      prepare: false,
      ssl: local || /sslmode=/.test(url) ? undefined : "require",
      max: 5,
      idle_timeout: 20,
      connect_timeout: 15,
      onnotice: () => {},
    });
  }

  private columns(table: string) {
    const columns = COLUMNS.get(table);
    if (!columns) throw Object.assign(new Error(`Unknown table ${table}`), { code: "42P01" });
    return columns;
  }

  private returning(table: string, fields?: string[]) {
    const columns = this.columns(table);
    const names = fields ?? [...columns.keys()];
    return ["id", ...names.map((name) => selectExpr(name, this.type(table, name)))].join(", ");
  }

  private type(table: string, field: string) {
    const type = this.columns(table).get(field);
    if (!type) throw new Error(`Unknown field ${table}.${field}`);
    return type;
  }

  private async query<F extends Fields>(text: string, params: unknown[]) {
    const rows = await this.sql.unsafe(text, params as postgres.ParameterOrJSON<never>[]);
    return rows.map((row) => toStored<F>(row as Record<string, unknown>));
  }

  async select<F extends Fields>(table: string, options: SelectOptions = {}): Promise<StoredRecord<F>[]> {
    const params: unknown[] = [];
    let text = `SELECT ${this.returning(table, options.fields)} FROM ${ident(table)}`;
    if (options.filter) text += ` WHERE ${toWhere(table, options.filter, params)}`;
    const order = (options.sort ?? []).map((s) => {
      this.type(table, s.field);
      // Empty values sort first ascending (last descending), as they did in Airtable.
      return s.direction === "desc" ? `${ident(s.field)} DESC NULLS LAST` : `${ident(s.field)} ASC NULLS FIRST`;
    });
    text += ` ORDER BY ${[...order, `"_seq"`].join(", ")}`;
    if (options.maxRecords) text += ` LIMIT ${Math.floor(options.maxRecords)}`;
    return this.query<F>(text, params);
  }

  async find<F extends Fields>(table: string, id: string): Promise<StoredRecord<F> | null> {
    const rows = await this.query<F>(`SELECT ${this.returning(table)} FROM ${ident(table)} WHERE id = $1`, [id]);
    return rows[0] ?? null;
  }

  async findForUpdate<F extends Fields>(table: string, id: string): Promise<StoredRecord<F> | null> {
    if (!this.inTransaction) throw new Error("findForUpdate must run inside transaction()");
    const rows = await this.query<F>(`SELECT ${this.returning(table)} FROM ${ident(table)} WHERE id = $1 FOR UPDATE`, [id]);
    return rows[0] ?? null;
  }

  async transaction<T>(fn: (tx: Driver) => Promise<T>): Promise<T> {
    // Already inside one: just join it (Postgres has no nested BEGIN).
    if (this.inTransaction) return fn(this);
    // BEGIN … COMMIT on one connection; any error rolls everything back.
    return (await this.sql.begin((tx) => fn(new PostgresDriver(tx)))) as T;
  }

  async create<F extends Fields>(table: string, rows: F[]): Promise<StoredRecord<F>[]> {
    const out: StoredRecord<F>[] = [];
    for (const batch of chunk(rows, WRITE_BATCH)) {
      const names = [...new Set(batch.flatMap((row) => Object.keys(row)))];
      const types = names.map((name) => this.type(table, name));
      if (names.length === 0) {
        for (let i = 0; i < batch.length; i++) {
          out.push(...(await this.query<F>(`INSERT INTO ${ident(table)} DEFAULT VALUES RETURNING ${this.returning(table)}`, [])));
        }
        continue;
      }
      const params: unknown[] = [];
      const values = batch.map((row) => {
        const cells = names.map((name, i) => {
          params.push(toParam(row[name], types[i]!));
          return `$${params.length}::${types[i]}`;
        });
        return `(${cells.join(", ")})`;
      });
      const text = `INSERT INTO ${ident(table)} (${names.map(ident).join(", ")}) VALUES ${values.join(", ")} RETURNING ${this.returning(table)}`;
      out.push(...(await this.query<F>(text, params)));
    }
    return out;
  }

  async update<F extends Fields>(
    table: string,
    rows: { id: string; fields: Partial<F> }[],
  ): Promise<StoredRecord<F>[]> {
    const out: StoredRecord<F>[] = [];
    for (const { id, fields } of rows) {
      const entries = Object.entries(fields).filter(([, v]) => v !== undefined);
      const params: unknown[] = [id];
      const sets = entries.map(([name, value]) => {
        const type = this.type(table, name);
        params.push(toParam(value as FieldValue, type));
        return `${ident(name)} = $${params.length}::${type}`;
      });
      const text = sets.length
        ? `UPDATE ${ident(table)} SET ${sets.join(", ")} WHERE id = $1 RETURNING ${this.returning(table)}`
        : `SELECT ${this.returning(table)} FROM ${ident(table)} WHERE id = $1`;
      const [row] = await this.query<F>(text, params);
      if (!row) throw notFound(table, id);
      out.push(row);
    }
    return out;
  }

  async destroy(table: string, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    this.columns(table);
    await this.sql.unsafe(`DELETE FROM ${ident(table)} WHERE id = ANY($1::text[])`, [ids]);
  }

  /** Run raw SQL (schema setup). */
  async execute(text: string) {
    await this.sql.unsafe(text);
  }

  async close() {
    await this.sql.end({ timeout: 5 });
  }
}
