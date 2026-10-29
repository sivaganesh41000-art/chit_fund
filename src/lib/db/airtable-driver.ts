import https from "node:https";
import Airtable, { type FieldSet } from "airtable";
import { chunk, type Driver, type Fields, type SelectOptions, type StoredRecord } from "./driver";
import { toFormula } from "./formula";
import { RateLimiter, withRetry } from "./rate-limiter";

/** Airtable accepts at most 10 records per create/update/delete call. */
const WRITE_BATCH = 10;

/**
 * Node's default HTTPS agent closes idle connections after 5 seconds, and opening a new
 * one to Airtable costs ~3.5s (measured from India) versus ~0.4s on a reused one. The
 * airtable package sends requests through `https.globalAgent`, so give it a 60-second
 * keep-alive. Dropped connections surface as ECONNRESET, which withRetry retries.
 */
function keepAirtableConnectionsWarm() {
  const agent = https.globalAgent as https.Agent & { __chitfundKeepAlive?: true };
  if (agent.__chitfundKeepAlive) return;
  (https as { globalAgent: https.Agent }).globalAgent = Object.assign(
    new https.Agent({ keepAlive: true, timeout: 60_000, maxSockets: 10 }),
    { __chitfundKeepAlive: true as const },
  );
}

type AirtableRecordLike = { id: string; fields: FieldSet };

function toStored<F extends Fields>(record: AirtableRecordLike): StoredRecord<F> {
  return { id: record.id, fields: record.fields as unknown as F };
}

/**
 * Talks to Airtable through the official `airtable` package. Every HTTP request
 * (including each page of a select) first waits for the shared 5 req/s limiter,
 * and rate-limit / server errors are retried with backoff.
 */
export class AirtableDriver implements Driver {
  readonly kind = "airtable" as const;
  private readonly base: Airtable.Base;
  private readonly limiter = new RateLimiter(5, 1000);

  constructor(apiKey: string, baseId: string) {
    keepAirtableConnectionsWarm();
    // We handle retries ourselves so retried requests also respect the limiter.
    this.base = new Airtable({ apiKey, noRetryIfRateLimited: true, requestTimeout: 30_000 }).base(baseId);
  }

  private async request<T>(fn: () => Promise<T>): Promise<T> {
    return withRetry(async () => {
      await this.limiter.acquire();
      return fn();
    });
  }

  async select<F extends Fields>(table: string, options: SelectOptions = {}): Promise<StoredRecord<F>[]> {
    return withRetry(async () => {
      const out: StoredRecord<F>[] = [];
      await this.limiter.acquire();
      await this.base(table)
        .select({
          pageSize: 100,
          ...(options.filter && { filterByFormula: toFormula(options.filter) }),
          ...(options.fields && { fields: options.fields }),
          ...(options.sort && {
            sort: options.sort.map((s) => ({ field: s.field, direction: s.direction ?? "asc" })),
          }),
          ...(options.maxRecords && { maxRecords: options.maxRecords }),
        })
        .eachPage((records, next) => {
          for (const record of records) out.push(toStored<F>(record));
          // Gate every following page request on the limiter too.
          this.limiter.acquire().then(next, next);
        });
      return out;
    });
  }

  async find<F extends Fields>(table: string, id: string): Promise<StoredRecord<F> | null> {
    try {
      return toStored<F>(await this.request(() => this.base(table).find(id)));
    } catch (error) {
      if ((error as { statusCode?: number }).statusCode === 404) return null;
      throw error;
    }
  }

  async create<F extends Fields>(table: string, rows: F[]): Promise<StoredRecord<F>[]> {
    const out: StoredRecord<F>[] = [];
    for (const batch of chunk(rows, WRITE_BATCH)) {
      const created = await this.request(() =>
        this.base(table).create(
          batch.map((fields) => ({ fields: fields as unknown as Partial<FieldSet> })),
          { typecast: true },
        ),
      );
      out.push(...created.map((r) => toStored<F>(r)));
    }
    return out;
  }

  async update<F extends Fields>(
    table: string,
    rows: { id: string; fields: Partial<F> }[],
  ): Promise<StoredRecord<F>[]> {
    const out: StoredRecord<F>[] = [];
    for (const batch of chunk(rows, WRITE_BATCH)) {
      const updated = await this.request(() =>
        this.base(table).update(
          batch.map((row) => ({ id: row.id, fields: row.fields as unknown as Partial<FieldSet> })),
          { typecast: true },
        ),
      );
      out.push(...updated.map((r) => toStored<F>(r)));
    }
    return out;
  }

  async destroy(table: string, ids: string[]): Promise<void> {
    for (const batch of chunk(ids, WRITE_BATCH)) {
      await this.request(() => this.base(table).destroy(batch));
    }
  }
}
