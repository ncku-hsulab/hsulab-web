import { bearerIdentity, bearerToken } from "@/features/auth/server/api-token.server";
import type { Identity } from "@/features/auth/server/permissions.server";
import { operations, type Operation, type OperationId } from "@/features/api/lib/contract";
import { readLimitedBytes, readLimitedText } from "@/server/request-body.server";
import { handlers, type HandlerInput } from "./handlers.server";
import { ApiError, errorResponse, jsonResponse, maxApiBodyBytes, parsed } from "./http.server";
import { apiQuotas } from "./quota.server";

/**
 * `/api/v1/*`: routes a request through the contract table. Authenticated operations read
 * only `Authorization: Bearer`; cookies are never consulted, so there is no ambient
 * credential for cross-site forgery to ride on (and no CORS headers are ever sent).
 */

const prefix = "/api/v1";
const entries = Object.entries(operations) as [OperationId, Operation][];
const templates = entries.map(([id, operation]) => ({
  id,
  operation,
  segments: operation.path.split("/").slice(1),
}));

type Match = { id: OperationId; operation: Operation; params: Record<string, string> };

function route(method: string, pathname: string): Match | ApiError {
  if (!pathname.startsWith(`${prefix}/`)) return new ApiError("not_found");
  let segments: string[];
  try {
    segments = pathname
      .slice(prefix.length + 1)
      .split("/")
      .map(decodeURIComponent);
  } catch {
    return new ApiError("not_found");
  }
  if (segments.some((segment) => !segment)) return new ApiError("not_found");
  // The most specific template wins: `/publications/members` before `/publications/{id}`.
  let best: { score: number; path: string } | null = null;
  for (const template of templates) {
    if (template.segments.length !== segments.length) continue;
    let score = 0;
    const fits = template.segments.every((part, index) => {
      if (part.startsWith("{")) return true;
      score++;
      return part === segments[index];
    });
    if (fits && (!best || score > best.score)) best = { score, path: template.operation.path };
  }
  if (!best) return new ApiError("not_found");
  const candidates = templates.filter((template) => template.operation.path === best.path);
  const chosen = candidates.find((template) => template.operation.method === method.toLowerCase());
  if (!chosen)
    return new ApiError("method_not_allowed", {
      details: { allow: candidates.map((template) => template.operation.method.toUpperCase()) },
    });
  const params = Object.fromEntries(
    chosen.segments.flatMap((part, index) =>
      part.startsWith("{") ? [[part.slice(1, -1), segments[index]]] : [],
    ),
  );
  return { id: chosen.id, operation: chosen.operation, params };
}

async function authenticate(request: Request, client: string): Promise<Identity> {
  const token = bearerToken(request.headers.get("authorization"));
  if (token === null) throw new ApiError("unauthorized");
  if (token === "malformed") throw new ApiError("invalid_token");
  const result = await bearerIdentity(
    token,
    // The client’s own window first, so a client over its limit does not use up the shared one.
    () => !apiQuotas.introspectClient.take(client) && !apiQuotas.introspectAll.take("all"),
  );
  if (result.state === "invalid") throw new ApiError("invalid_token");
  if (result.state === "rate_limited") throw new ApiError("rate_limited", { retryAfter: 60 });
  if (result.state === "unavailable") throw new ApiError("unavailable");
  return result.identity;
}

async function readBody(request: Request): Promise<unknown> {
  const type = request.headers.get("content-type") ?? "";
  if (!/^application\/json(?:\s*;|$)/i.test(type)) throw new ApiError("unsupported_media_type");
  const text = await readLimitedText(request, maxApiBodyBytes).catch(() => "");
  if (text === null) throw new ApiError("payload_too_large");
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError("invalid_request", { message: "The body is not valid JSON." });
  }
}

/** Room for the multipart boundaries and part headers around the one file. */
const multipartOverhead = 64 * 1024;

/**
 * A multipart body with exactly one file in `file` and at most one value for each of the
 * named text `fields`; returns the file's bytes and those values.
 */
async function readUpload(
  request: Request,
  { maxBytes, fields = [] }: NonNullable<Operation["upload"]>,
): Promise<{ file: Buffer } & Record<string, string | Buffer>> {
  const type = request.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data\s*;\s*boundary=/i.test(type))
    throw new ApiError("unsupported_media_type", {
      message: "Send multipart/form-data with the image in the field file.",
    });
  const bytes = await readLimitedBytes(request, maxBytes + multipartOverhead).catch(() => null);
  if (bytes === null) throw new ApiError("payload_too_large");
  let form: FormData;
  try {
    form = await new Response(new Uint8Array(bytes), {
      headers: { "content-type": type },
    }).formData();
  } catch {
    throw new ApiError("invalid_request", { message: "The multipart body could not be read." });
  }
  const files = form.getAll("file");
  const file = files[0];
  if (files.length !== 1 || !(file instanceof File))
    throw new ApiError("invalid_request", { message: "Send exactly one file, in the field file." });
  const values: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (key === "file") continue;
    if (!fields.includes(key) || typeof value !== "string" || key in values)
      throw new ApiError("invalid_request", {
        message: fields.length
          ? `Send one file in the field file, and only ${fields.join(", ")} besides it.`
          : "Send exactly one file, in the field file.",
      });
    values[key] = value;
  }
  if (file.size > maxBytes) throw new ApiError("payload_too_large");
  return { ...values, file: Buffer.from(await file.arrayBuffer()) };
}

function quota(operation: Operation, identity: Identity) {
  if (!operation.quota || identity?.state !== "authenticated") return;
  const wait = apiQuotas[operation.quota].take(`${identity.issuer}\n${identity.subject}`);
  if (wait) throw new ApiError("rate_limited", { retryAfter: wait });
}

const publicCache = "public, max-age=300";

/**
 * Handles one `/api/v1` request. `client` is the address the server observed (never a header
 * the client chose), used only to bound token introspection.
 */
export async function apiV1Response(request: Request, client: string | undefined) {
  const match = route(request.method, new URL(request.url).pathname);
  if (match instanceof ApiError)
    return errorResponse(
      match,
      match.code === "method_not_allowed" ? { allow: String(match.detail.details?.allow) } : {},
    );
  const { id, operation } = match;
  try {
    const identity = operation.auth
      ? await authenticate(request, `client:${client || "direct"}`)
      : null;
    quota(operation, identity);
    const input = {
      identity,
      params: operation.params ? parsed(operation.params, match.params) : {},
      query: operation.query
        ? parsed(operation.query, Object.fromEntries(new URL(request.url).searchParams))
        : {},
      body: operation.upload
        ? await readUpload(request, operation.upload)
        : operation.body
          ? await readBody(request)
          : undefined,
    } as HandlerInput<typeof id>;
    const handler = handlers[id] as (input: HandlerInput<typeof id>) => Promise<unknown>;
    const result = operation.response.parse(await handler(input));
    if (!operation.auth) {
      const etag =
        id === "richTextSchema" ? `"${(result as { version: string }).version}"` : undefined;
      if (etag && request.headers.get("if-none-match") === etag)
        return new Response(null, { status: 304, headers: { etag, "cache-control": publicCache } });
      return jsonResponse(result, 200, {
        "cache-control": publicCache,
        ...(etag ? { etag } : {}),
      });
    }
    return jsonResponse(result, operation.status ?? 200);
  } catch (error) {
    if (error instanceof ApiError) return errorResponse(error);
    console.error("Website API operation failed", id);
    return errorResponse(new ApiError("unavailable"));
  }
}
