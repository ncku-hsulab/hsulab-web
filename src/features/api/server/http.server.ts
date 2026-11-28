import type { z } from "zod";
import { errorStatus, type ApiErrorCode } from "@/features/api/lib/errors";

/** A refusal with its API error code; becomes `{error, message?, details?}`. */
export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    readonly detail: {
      message?: string;
      details?: Record<string, unknown>;
      retryAfter?: number;
    } = {},
  ) {
    super(code);
  }
}

const baseHeaders = {
  "content-type": "application/json; charset=utf-8",
  "x-content-type-options": "nosniff",
  "x-robots-tag": "noindex, nofollow",
  "referrer-policy": "no-referrer",
};

export function jsonResponse(
  body: unknown,
  status: number,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "cache-control": "no-store", ...baseHeaders, ...headers },
  });
}

export function errorResponse(error: ApiError, headers: Record<string, string> = {}): Response {
  const { message, details, retryAfter } = error.detail;
  return jsonResponse(
    {
      error: error.code,
      ...(message ? { message } : {}),
      ...(details ? { details } : {}),
      ...(retryAfter ? { retryAfter } : {}),
    },
    errorStatus[error.code],
    {
      ...(retryAfter ? { "retry-after": String(retryAfter) } : {}),
      ...(error.code === "unauthorized"
        ? { "www-authenticate": 'Bearer realm="hsulab-website"' }
        : {}),
      ...(error.code === "invalid_token"
        ? { "www-authenticate": 'Bearer realm="hsulab-website", error="invalid_token"' }
        : {}),
      ...headers,
    },
  );
}

/** Validates against a schema, reporting the first issues as `details.issues`. */
export function parsed<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new ApiError("invalid_request", {
    details: {
      issues: result.error.issues.slice(0, 20).map((issue) => ({
        path: issue.path.map(String).join("."),
        code: issue.code,
        message: issue.message,
      })),
    },
  });
}

/** Largest request body the API reads: two 80,000-character bodies of multibyte text fit. */
export const maxApiBodyBytes = 1_048_576;
