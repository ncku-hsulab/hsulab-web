/** Error codes of the versioned website API and their HTTP status. */
export const errorStatus = {
  invalid_request: 400,
  unauthorized: 401,
  invalid_token: 401,
  forbidden: 403,
  not_found: 404,
  method_not_allowed: 405,
  conflict: 409,
  duplicate_slug: 409,
  translation_exists: 409,
  duplicate_doi: 409,
  payload_too_large: 413,
  unsupported_media_type: 415,
  author_required: 422,
  alt_required: 422,
  content_rejected: 422,
  unsupported: 422,
  rate_limited: 429,
  unavailable: 503,
} as const;

export type ApiErrorCode = keyof typeof errorStatus;
export const apiErrorCodes = Object.keys(errorStatus) as [ApiErrorCode, ...ApiErrorCode[]];

/** Workspace error codes (server functions) as API errors. */
export const workspaceErrors: Record<string, ApiErrorCode> = {
  // A bearer token was already checked; an identity without a website profile is refused.
  SIGNED_OUT: "forbidden",
  FORBIDDEN: "forbidden",
  INVALID: "invalid_request",
  CONFLICT: "conflict",
  DUPLICATE_SLUG: "duplicate_slug",
  TRANSLATION_EXISTS: "translation_exists",
  AUTHOR_REQUIRED: "author_required",
  ALT_REQUIRED: "alt_required",
  DUPLICATE_DOI: "duplicate_doi",
  NOT_FOUND: "not_found",
  RATE_LIMIT: "rate_limited",
  UNSUPPORTED: "unsupported",
  UNAVAILABLE: "unavailable",
};
