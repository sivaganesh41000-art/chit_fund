/**
 * Sliding-window limiter: at most `limit` request starts per `windowMs`.
 * Airtable allows 5 requests/second per base; going over earns a 30-second lockout.
 */
export class RateLimiter {
  private starts: number[] = [];
  private chain: Promise<void> = Promise.resolve();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  /** Resolves when the caller may start one request. Callers are served in order. */
  acquire(): Promise<void> {
    const turn = this.chain.then(() => this.waitForSlot());
    this.chain = turn.catch(() => undefined);
    return turn;
  }

  private async waitForSlot() {
    for (;;) {
      const now = this.now();
      this.starts = this.starts.filter((t) => now - t < this.windowMs);
      if (this.starts.length < this.limit) {
        this.starts.push(now);
        return;
      }
      await this.sleep(this.windowMs - (now - this.starts[0]!) + 1);
    }
  }
}

/** Errors worth retrying: rate limits and transient server/network failures. */
export function isRetryable(error: unknown) {
  const status = (error as { statusCode?: number } | null)?.statusCode;
  if (status === 429) return true;
  if (typeof status === "number") return status >= 500;
  const code = (error as { code?: string } | null)?.code;
  return code === "ECONNRESET" || code === "ETIMEDOUT" || code === "ENOTFOUND";
}

/** Retry `fn` with exponential backoff (1s, 2s, 4s… capped at 30s). */
export async function withRetry<T>(
  fn: () => Promise<T>,
  {
    retries = 5,
    baseMs = 1000,
    maxMs = 30_000,
    sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
  }: { retries?: number; baseMs?: number; maxMs?: number; sleep?: (ms: number) => Promise<void> } = {},
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (attempt >= retries || !isRetryable(error)) throw error;
      // Airtable asks clients to wait 30s after a 429.
      const status = (error as { statusCode?: number }).statusCode;
      const delay = status === 429 ? maxMs : Math.min(maxMs, baseMs * 2 ** attempt);
      await sleep(delay);
    }
  }
}
