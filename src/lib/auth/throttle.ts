/**
 * Slows down password guessing: after 5 wrong passwords for an email, that email is
 * locked for 15 minutes. In-memory, so it is per server instance — a speed bump on
 * top of bcrypt, not a full defence.
 */
export const MAX_FAILURES = 5;
export const LOCK_MS = 15 * 60 * 1000;

interface Entry {
  failures: number;
  firstFailure: number;
  lockedUntil: number;
}

export class LoginThrottle {
  private readonly entries = new Map<string, Entry>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Milliseconds until this key may try again (0 = allowed). */
  retryAfter(key: string) {
    const entry = this.entries.get(key);
    if (!entry) return 0;
    return Math.max(0, entry.lockedUntil - this.now());
  }

  recordFailure(key: string) {
    const now = this.now();
    let entry = this.entries.get(key);
    if (!entry || now - entry.firstFailure > LOCK_MS) {
      entry = { failures: 0, firstFailure: now, lockedUntil: 0 };
      this.entries.set(key, entry);
    }
    entry.failures++;
    if (entry.failures >= MAX_FAILURES) entry.lockedUntil = now + LOCK_MS;
  }

  recordSuccess(key: string) {
    this.entries.delete(key);
  }
}

const g = globalThis as { __chitfundLoginThrottle?: LoginThrottle };
export const loginThrottle = (g.__chitfundLoginThrottle ??= new LoginThrottle());
