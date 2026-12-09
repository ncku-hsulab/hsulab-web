import { createMiddleware } from "@tanstack/react-start";
import { isNotFound, isRedirect } from "@tanstack/react-router";
import { ZodError } from "zod";

/**
 * Stable failures for every server function (registered once in src/start.ts). A client sees
 * one of: a domain refusal's code (FORBIDDEN, CONFLICT, …), `INVALID` for input that failed
 * validation, or `UNAVAILABLE`. Database, driver and network text never reaches the client:
 * it is logged on the server instead.
 */

const stableCode = /^[A-Z][A-Z_]{1,39}$/;

/** A domain error carries its code as `code` (or as its message); Node and Prisma errors do not. */
function domainCode(error: Error): string | null {
  const record = error as Error & { code?: unknown; errno?: unknown; syscall?: unknown };
  if (record.errno !== undefined || record.syscall !== undefined) return null;
  if (typeof record.code === "string" && stableCode.test(record.code)) return record.code;
  return stableCode.test(error.message) ? error.message : null;
}

/**
 * TanStack throws a standard-schema validator's issues as the error message (a JSON array of
 * `{ message }`), not as a ZodError; both mean the input was refused.
 */
function isValidationFailure(error: Error): boolean {
  if (error instanceof ZodError) return true;
  if (!error.message.startsWith("[")) return false;
  try {
    const issues: unknown = JSON.parse(error.message);
    return (
      Array.isArray(issues) &&
      issues.length > 0 &&
      issues.every(
        (issue) =>
          typeof issue === "object" &&
          issue !== null &&
          typeof (issue as { message?: unknown }).message === "string",
      )
    );
  } catch {
    return false;
  }
}

/** What the client receives in place of `error` (the same error when it is a control-flow signal). */
export function clientVisibleError(error: unknown): unknown {
  if (isRedirect(error) || isNotFound(error)) return error;
  if (error instanceof Error) {
    if (isValidationFailure(error)) return new Error("INVALID");
    const code = domainCode(error);
    if (code) return new Error(code);
  }
  return new Error("UNAVAILABLE");
}

export const stableFunctionErrors = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    try {
      return await next();
    } catch (error) {
      const visible = clientVisibleError(error);
      if (visible !== error) console.error("Website server function failed", error);
      throw visible;
    }
  },
);
