import type { ZodError, ZodType, ZodTypeDef } from "zod";

export type DomainErrorCode =
  | "VALIDATION"
  | "NOT_FOUND"
  | "DUPLICATE"
  | "GROUP_FULL"
  | "GROUP_CLOSED"
  | "CONFLICT";

/** A business-rule violation with a message that is safe to show to the user. */
export class DomainError extends Error {
  constructor(
    readonly code: DomainErrorCode,
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

/** Thrown when the app cannot reach a configured database at all. */
export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

/** Parse input with Zod, turning the first problem into a readable DomainError. */
export function parseInput<T>(schema: ZodType<T, ZodTypeDef, unknown>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const issue = (result.error as ZodError).issues[0]!;
  throw new DomainError("VALIDATION", issue.message, issue.path.join(".") || undefined);
}
