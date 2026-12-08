import type { Driver, FieldValue, Fields, Filter, SelectOptions, StoredRecord } from "./driver";

/** Missing, "", false and [] all count as "empty", as in the Postgres driver. */
function isEmpty(value: FieldValue) {
  return value === undefined || value === null || value === "" || value === false;
}

export function matches(fields: Fields, filter: Filter): boolean {
  if ("and" in filter) return filter.and.every((f) => matches(fields, f));
  if ("or" in filter) return filter.or.some((f) => matches(fields, f));
  const value = fields[filter.field];
  if ("eq" in filter) {
    if (typeof filter.eq === "boolean") return filter.eq ? !isEmpty(value) : isEmpty(value);
    return value === filter.eq;
  }
  if ("digitsEq" in filter) return String(value ?? "").replace(/\D/g, "") === filter.digitsEq.replace(/\D/g, "");
  if ("in" in filter) return filter.in.some((v) => v === value);
  if (typeof value !== "string" || value === "") return false;
  const day = value.slice(0, 10);
  if (filter.from && day < filter.from) return false;
  if (filter.to && day > filter.to) return false;
  return true;
}

function compare(a: FieldValue, b: FieldValue) {
  if (isEmpty(a) && isEmpty(b)) return 0;
  if (isEmpty(a)) return -1;
  if (isEmpty(b)) return 1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
}

/**
 * In-process store with the same behaviour as the Postgres driver.
 * Used for local demo mode (no DATABASE_URL) and for tests.
 */
export class MemoryDriver implements Driver {
  readonly kind = "memory" as const;
  private readonly tables = new Map<string, Map<string, Fields>>();
  private counter = 0;

  private table(name: string) {
    let t = this.tables.get(name);
    if (!t) {
      t = new Map();
      this.tables.set(name, t);
    }
    return t;
  }

  private nextId() {
    this.counter += 1;
    return `rec${this.counter.toString(36).padStart(14, "0")}`;
  }

  async select<F extends Fields>(name: string, options: SelectOptions = {}): Promise<StoredRecord<F>[]> {
    let rows = [...this.table(name).entries()].map(([id, fields]) => ({ id, fields: { ...fields } }));
    if (options.filter) rows = rows.filter((r) => matches(r.fields, options.filter!));
    if (options.sort) {
      const sorts = options.sort;
      rows.sort((a, b) => {
        for (const s of sorts) {
          const d = compare(a.fields[s.field], b.fields[s.field]);
          if (d !== 0) return s.direction === "desc" ? -d : d;
        }
        return 0;
      });
    }
    if (options.maxRecords) rows = rows.slice(0, options.maxRecords);
    if (options.fields) {
      const keep = new Set(options.fields);
      rows = rows.map((r) => ({
        id: r.id,
        fields: Object.fromEntries(Object.entries(r.fields).filter(([k]) => keep.has(k))),
      }));
    }
    return rows as StoredRecord<F>[];
  }

  async find<F extends Fields>(name: string, id: string): Promise<StoredRecord<F> | null> {
    const fields = this.table(name).get(id);
    return fields ? { id, fields: { ...fields } as F } : null;
  }

  async create<F extends Fields>(name: string, rows: F[]): Promise<StoredRecord<F>[]> {
    return rows.map((fields) => {
      const id = this.nextId();
      const clean = Object.fromEntries(Object.entries(fields).filter(([, v]) => !isEmpty(v))) as F;
      this.table(name).set(id, clean);
      return { id, fields: { ...clean } };
    });
  }

  async update<F extends Fields>(
    name: string,
    rows: { id: string; fields: Partial<F> }[],
  ): Promise<StoredRecord<F>[]> {
    const table = this.table(name);
    return rows.map(({ id, fields }) => {
      const current = table.get(id);
      if (!current) throw Object.assign(new Error(`Record ${id} not found in ${name}`), { statusCode: 404 });
      const next: Fields = { ...current };
      for (const [k, v] of Object.entries(fields)) {
        if (isEmpty(v as FieldValue)) delete next[k];
        else next[k] = v as FieldValue;
      }
      table.set(id, next);
      return { id, fields: { ...next } as F };
    });
  }

  async destroy(name: string, ids: string[]): Promise<void> {
    const table = this.table(name);
    for (const id of ids) table.delete(id);
  }

  /** Transactions run one at a time (like row locks), and a failed one is rolled back. */
  private queue: Promise<unknown> = Promise.resolve();

  async transaction<T>(fn: (tx: Driver) => Promise<T>): Promise<T> {
    // The callback gets its own handle, so a nested transaction() joins this one
    // while unrelated callers still wait their turn in the queue.
    const tx: Driver = {
      kind: "memory",
      select: this.select.bind(this) as Driver["select"],
      find: this.find.bind(this) as Driver["find"],
      findForUpdate: this.findForUpdate.bind(this) as Driver["findForUpdate"],
      create: this.create.bind(this) as Driver["create"],
      update: this.update.bind(this) as Driver["update"],
      destroy: this.destroy.bind(this),
      transaction: (inner) => inner(tx),
    };
    const run = this.queue.then(async () => {
      const snapshot = new Map([...this.tables].map(([name, t]) => [name, new Map([...t].map(([id, f]) => [id, { ...f }]))]));
      try {
        return await fn(tx);
      } catch (error) {
        this.tables.clear();
        for (const [name, t] of snapshot) this.tables.set(name, t);
        throw error;
      }
    });
    this.queue = run.catch(() => {});
    return run;
  }

  async findForUpdate<F extends Fields>(name: string, id: string): Promise<StoredRecord<F> | null> {
    return this.find<F>(name, id);
  }
}
