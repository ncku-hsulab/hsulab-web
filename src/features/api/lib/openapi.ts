import { z } from "zod";
import { errorSchema, operations, type Operation } from "./contract";
import { contentImageLimits } from "@/features/rich-text/lib/content-images";
import { errorStatus, type ApiErrorCode } from "./errors";

/**
 * OpenAPI 3.1 for `/api/v1`, generated from the contract's zod schemas with zod's own JSON
 * Schema conversion (draft 2020-12, the dialect OpenAPI 3.1 uses). Deterministic, so the
 * committed copy (`openapi/website-api.json`) can be checked for drift.
 */

type JsonSchema = Record<string, unknown>;

function jsonSchema(schema: z.ZodType, io: "input" | "output"): JsonSchema {
  const { $schema: _, ...rest } = z.toJSONSchema(schema, { io, unrepresentable: "any" });
  return rest;
}

function parameters(schema: z.ZodObject | undefined, location: "path" | "query") {
  if (!schema) return [];
  return Object.entries(schema.shape).map(([name, field]) => {
    const optional = field.safeParse(undefined).success;
    return {
      name,
      in: location,
      required: location === "path" || !optional,
      schema: jsonSchema(field instanceof z.ZodOptional ? field.unwrap() : field, "input"),
    };
  });
}

const errorRef = { $ref: "#/components/schemas/Error" };
const errorResponse = (description: string) => ({
  description,
  content: { "application/json": { schema: errorRef } },
});
const commonErrors: ApiErrorCode[] = ["invalid_request", "unavailable"];
const authErrors: ApiErrorCode[] = ["unauthorized", "invalid_token", "forbidden", "rate_limited"];
const bodyErrors: ApiErrorCode[] = ["payload_too_large", "unsupported_media_type"];

/** Named component schemas; one name always stands for one schema. */
class Components {
  readonly schemas: Record<string, JsonSchema> = {};
  private readonly sources = new Map<string, z.ZodType>();
  ref(name: string, schema: z.ZodType, io: "input" | "output") {
    const known = this.sources.get(name);
    if (known && known !== schema) throw new Error(`OpenAPI component ${name} names two schemas`);
    if (!known) {
      this.sources.set(name, schema);
      this.schemas[name] = jsonSchema(schema, io);
    }
    return { $ref: `#/components/schemas/${name}` };
  }
}

function responses(operation: Operation, components: Components) {
  const codes = new Set<ApiErrorCode>([
    ...commonErrors,
    ...(operation.auth ? authErrors : []),
    ...(operation.body ? bodyErrors : []),
    ...(operation.params ? (["not_found"] as const) : []),
    ...(operation.errors ?? []),
  ]);
  const byStatus = new Map<number, ApiErrorCode[]>();
  for (const code of codes) {
    const status = errorStatus[code];
    byStatus.set(status, [...(byStatus.get(status) ?? []), code]);
  }
  return {
    [String(operation.status ?? 200)]: {
      description: "Success",
      content: {
        "application/json": {
          schema: components.ref(operation.responseName, operation.response, "output"),
        },
      },
    },
    ...Object.fromEntries(
      [...byStatus.entries()]
        .sort(([a], [b]) => a - b)
        .map(([status, list]) => [String(status), errorResponse(list.join(", "))]),
    ),
  };
}

export function openApiDocument() {
  const components = new Components();
  components.ref("Error", errorSchema, "output");
  const paths: Record<string, Record<string, unknown>> = {};
  for (const [operationId, entry] of Object.entries(operations)) {
    const operation: Operation = entry;
    const path = `/api/v1${operation.path}`;
    paths[path] ??= {};
    paths[path][operation.method] = {
      operationId,
      summary: operation.summary,
      security: operation.auth ? [{ bearer: [] }] : [],
      parameters: [
        ...parameters(operation.params, "path"),
        ...parameters(operation.query, "query"),
      ],
      ...(operation.body
        ? {
            requestBody: {
              required: true,
              content: {
                [operation.upload ? "multipart/form-data" : "application/json"]: {
                  schema: components.ref(
                    operation.bodyName ?? `${operationId}Body`,
                    operation.body,
                    "input",
                  ),
                },
              },
            },
          }
        : {}),
      ...(operation.quota
        ? {
            description:
              (operation.quota === "write"
                ? "Counts toward the per-account quota of 60 writes per minute."
                : "Counts toward the per-account quota of 10 DOI lookups per minute.") +
              (operation.upload?.contentImage
                ? ` Uploads are also limited to ${contentImageLimits.uploadsPerHour} per hour and ${contentImageLimits.pendingPerMember} not yet used by any item, per account.`
                : ""),
          }
        : {}),
      responses: responses(operation, components),
    };
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "HsuLab website API",
      version: "1.0.0",
      description:
        "Bearer-only. Send a Portal access token issued for the website API resource (WEBSITE_API_RESOURCE); cookies are ignored. Permissions are those of the account's website role, exactly as in the publishing workspace.",
    },
    paths,
    components: {
      securitySchemes: {
        bearer: {
          type: "http",
          scheme: "bearer",
          description: "Opaque Portal access token whose audience is the website API resource.",
        },
      },
      schemas: Object.fromEntries(
        Object.entries(components.schemas).sort(([a], [b]) => a.localeCompare(b)),
      ),
    },
  };
}
