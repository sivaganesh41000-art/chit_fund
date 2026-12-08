/**
 * Storage-agnostic driver contract. Repositories only talk to this interface, so the
 * storage (Postgres, or memory for demo mode and tests) can change without touching the UI.
 */

export type FieldValue = string | number | boolean | string[] | null | undefined;
export type Fields = Record<string, FieldValue>;

export interface StoredRecord<F extends Fields = Fields> {
  id: string;
  fields: F;
}

/**
 * A tiny, portable filter language. Postgres compiles it to SQL (sql.ts);
 * the memory driver evaluates it in JS. Dates are compared as "YYYY-MM-DD" strings.
 */
export type Filter =
  | { field: string; eq: string | number | boolean }
  /** Compare digits only, so "(987) 654-3210" matches "9876543210". */
  | { field: string; digitsEq: string }
  | { field: string; in: (string | number)[] }
  | { field: string; from?: string; to?: string }
  | { and: Filter[] }
  | { or: Filter[] };

export interface SelectOptions {
  filter?: Filter;
  /** Only fetch these fields (keeps responses small). */
  fields?: string[];
  sort?: { field: string; direction?: "asc" | "desc" }[];
  maxRecords?: number;
}

export interface Driver {
  readonly kind: "postgres" | "memory";
  select<F extends Fields>(table: string, options?: SelectOptions): Promise<StoredRecord<F>[]>;
  find<F extends Fields>(table: string, id: string): Promise<StoredRecord<F> | null>;
  create<F extends Fields>(table: string, rows: F[]): Promise<StoredRecord<F>[]>;
  update<F extends Fields>(
    table: string,
    rows: { id: string; fields: Partial<F> }[],
  ): Promise<StoredRecord<F>[]>;
  destroy(table: string, ids: string[]): Promise<void>;
  /**
   * Run `fn` as one all-or-nothing unit: if it throws, none of its writes are kept.
   * Use the `tx` driver it is given (not getDriver()) for every read and write inside.
   */
  transaction<T>(fn: (tx: Driver) => Promise<T>): Promise<T>;
  /**
   * Inside a transaction: read a row and lock it until the transaction ends, so a second
   * transaction touching the same row waits instead of working from a stale copy.
   */
  findForUpdate<F extends Fields>(table: string, id: string): Promise<StoredRecord<F> | null>;
}

/** Split an array into chunks (keeps each write statement bounded). */
export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
