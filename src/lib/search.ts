/**
 * Customer matching for the global search. Pure functions (no I/O) so the rules are easy
 * to test: every word typed must match the name or area; 3+ digits also match the phone.
 */

export interface SearchableCustomer {
  name: string;
  phone: string;
  area?: string;
}

export function normalizeQuery(raw: string) {
  return raw.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Digits typed, ignoring a leading +91 / 0091 / 0, e.g. "+91 98765" -> "98765". */
export function queryDigits(q: string) {
  const s = q.trim().replace(/^(\+|00)91/, "");
  let digits = s.replace(/\D/g, "");
  if (digits.length > 10 && digits.startsWith("91")) digits = digits.slice(2);
  return digits.replace(/^0(?=\d)/, "");
}

/**
 * 0 = no match. Higher is better: exact name > name starts with query > a word starts
 * with each token > contains > area-only match. Phone matches rank just below exact.
 */
export function matchScore(c: SearchableCustomer, rawQuery: string): number {
  const q = normalizeQuery(rawQuery);
  if (!q) return 1;
  const name = c.name.toLowerCase();
  const area = (c.area ?? "").toLowerCase();

  // A phone search is (almost) all digits once spaces, +, - and brackets are ignored.
  const typedDigits = q.replace(/\D/g, "");
  const mostlyDigits = typedDigits.length >= 3 && typedDigits.length >= q.replace(/[\s+\-()]/g, "").length - 1;
  if (mostlyDigits) {
    const digits = queryDigits(q);
    return digits && c.phone.includes(digits) ? (c.phone.startsWith(digits) ? 90 : 70) : 0;
  }

  if (name === q) return 100;
  if (name.startsWith(q)) return 80;

  const words = name.split(/\s+/);
  let score = 60;
  for (const token of q.split(" ")) {
    if (words.some((w) => w.startsWith(token))) continue;
    if (name.includes(token)) {
      score = Math.min(score, 40);
      continue;
    }
    if (area.includes(token)) {
      score = Math.min(score, 30);
      continue;
    }
    return 0;
  }
  return score;
}

/** Split text into [plain, match, plain…] pieces for highlighting the typed words. */
export function highlightParts(text: string, rawQuery: string): { text: string; match: boolean }[] {
  const tokens = normalizeQuery(rawQuery)
    .split(" ")
    .filter((t) => t.length > 0 && !/^\d+$/.test(t));
  if (tokens.length === 0) return [{ text, match: false }];
  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = new RegExp(`(${escaped.join("|")})`, "gi");
  return text
    .split(pattern)
    .filter((part) => part !== "")
    .map((part) => ({ text: part, match: tokens.includes(part.toLowerCase()) }));
}
