import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { websiteDb } from "./db.server";
import { currentIdentity } from "./identity.server";
import { sanitizeRichHtml } from "./rich-content.server";

const kindSchema = z.enum(["news", "blog", "page"]);
const bodyFormatSchema = z.enum(["PLAIN", "RICH_HTML"]);
const pageFields = {
  visibility: z.enum(["PUBLIC", "INTERNAL"]).optional(),
  navigationLabel: z.string().trim().max(60).nullable().optional(),
  showInNavigation: z.boolean().optional(),
};
const fields = {
  ...pageFields,
  kind: kindSchema,
  slug: z
    .string()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  title: z.string().trim().min(1).max(180),
  body: z.string().trim().min(1).max(80_000),
  bodyFormat: bodyFormatSchema.default("PLAIN"),
};
const target = {
  kind: kindSchema,
  id: z
    .string()
    .min(8)
    .max(128)
    .regex(/^[A-Za-z0-9_-]+$/),
  version: z.number().int().min(1).max(2_147_483_646),
};
const changeSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), ...fields }),
  z.strictObject({
    action: z.literal("update"),
    ...target,
    slug: fields.slug,
    title: fields.title,
    body: fields.body,
    bodyFormat: fields.bodyFormat,
    ...pageFields,
  }),
  z.strictObject({ action: z.literal("publish"), ...target }),
  z.strictObject({ action: z.literal("unpublish"), ...target }),
]);
const readSchema = z.strictObject({ kind: kindSchema, id: target.id });
const listSchema = z.strictObject({
  kind: z.enum(["all", "news", "blog", "page"]).default("all"),
  status: z.enum(["all", "DRAFT", "PUBLISHED"]).default("all"),
  query: z.string().trim().max(100).default(""),
  cursor: z
    .strictObject({ kind: kindSchema, id: target.id, updatedAt: z.iso.datetime() })
    .nullable()
    .default(null),
});

type Identity = Awaited<ReturnType<typeof currentIdentity>>;
type Kind = z.infer<typeof kindSchema>;
type Change = z.infer<typeof changeSchema>;
type ListInput = z.infer<typeof listSchema>;
type Code = "FORBIDDEN" | "INVALID" | "CONFLICT" | "DUPLICATE_SLUG" | "UNAVAILABLE";

export class ContentError extends Error {
  constructor(public readonly code: Code) {
    super(code);
  }
}

function admin(identity: Identity) {
  if (identity?.state === "unavailable") throw new ContentError("UNAVAILABLE");
  if (identity?.state !== "authenticated" || !identity.member || !identity.roles.includes("admin"))
    throw new ContentError("FORBIDDEN");
  return {
    actorIssuer: identity.issuer,
    actorSubject: identity.subject,
    actorMemberId: identity.member.id,
  };
}

function validated<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new ContentError("INVALID");
  return parsed.data;
}

function safeBody(format: z.infer<typeof bodyFormatSchema>, body: string): string {
  if (format === "PLAIN") {
    if (Array.from(body).length > 20_000) throw new ContentError("INVALID");
    return body;
  }
  try {
    return sanitizeRichHtml(body).html;
  } catch {
    throw new ContentError("INVALID");
  }
}

function failure(error: unknown) {
  if (error instanceof ContentError) return error.code;
  if (error && typeof error === "object" && "code" in error && error.code === "P2002")
    return "DUPLICATE_SLUG" as const;
  console.error("Website content admin operation failed");
  return "UNAVAILABLE" as const;
}

function noStore() {
  setResponseHeader("Cache-Control", "private, no-store");
}

const kindOrder: Record<Kind, number> = { blog: 0, news: 1, page: 2 };
const pageSize = 25;

function beforeCursor(kind: Kind, cursor: NonNullable<ListInput["cursor"]>) {
  const updatedAt = new Date(cursor.updatedAt);
  if (kindOrder[kind] < kindOrder[cursor.kind]) return { updatedAt: { lt: updatedAt } };
  if (kindOrder[kind] > kindOrder[cursor.kind]) return { updatedAt: { lte: updatedAt } };
  return {
    OR: [{ updatedAt: { lt: updatedAt } }, { updatedAt, id: { lt: cursor.id } }],
  };
}

export const listAdminContent = createServerOnlyFn(
  async (identity: Identity, input: unknown = {}) => {
    admin(identity);
    const { kind, status, query, cursor } = validated(listSchema, input);
    const db = websiteDb();
    const select = {
      id: true,
      slug: true,
      title: true,
      status: true,
      version: true,
      updatedAt: true,
    } as const;
    const whereFor = (entryKind: Kind) => ({
      ...(status === "all" ? {} : { status }),
      ...(query
        ? {
            OR: [
              { title: { contains: query, mode: "insensitive" as const } },
              { slug: { contains: query, mode: "insensitive" as const } },
            ],
          }
        : {}),
      ...(cursor ? { AND: [beforeCursor(entryKind, cursor)] } : {}),
    });
    const orderBy = [{ updatedAt: "desc" as const }, { id: "desc" as const }];
    const [news, blogs, pages] = await Promise.all([
      kind === "all" || kind === "news"
        ? db.news.findMany({ where: whereFor("news"), select, orderBy, take: pageSize + 1 })
        : Promise.resolve([]),
      kind === "all" || kind === "blog"
        ? db.blogPost.findMany({ where: whereFor("blog"), select, orderBy, take: pageSize + 1 })
        : Promise.resolve([]),
      kind === "all" || kind === "page"
        ? db.customPage.findMany({ where: whereFor("page"), select, orderBy, take: pageSize + 1 })
        : Promise.resolve([]),
    ]);
    const rows = [
      ...news.map((item) => ({ ...item, kind: "news" as const })),
      ...blogs.map((item) => ({ ...item, kind: "blog" as const })),
      ...pages.map((item) => ({ ...item, kind: "page" as const })),
    ].sort(
      (a, b) =>
        b.updatedAt.getTime() - a.updatedAt.getTime() ||
        kindOrder[a.kind] - kindOrder[b.kind] ||
        (a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
    );
    const items = rows.slice(0, pageSize).map((item) => ({
      ...item,
      updatedAt: item.updatedAt.toISOString(),
    }));
    const last = items.at(-1);
    return {
      items,
      nextCursor:
        rows.length > pageSize && last
          ? { kind: last.kind, id: last.id, updatedAt: last.updatedAt }
          : null,
    };
  },
);

export const readAdminContent = createServerOnlyFn(async (identity: Identity, input: unknown) => {
  admin(identity);
  const { kind, id } = validated(readSchema, input);
  const db = websiteDb();
  const select = {
    id: true,
    slug: true,
    title: true,
    body: true,
    bodyFormat: true,
    status: true,
    version: true,
  } as const;
  const page =
    kind === "page"
      ? await db.customPage.findUnique({
          where: { id },
          select: { ...select, visibility: true, navigationLabel: true, showInNavigation: true },
        })
      : null;
  const item =
    kind === "news"
      ? await db.news.findUnique({ where: { id }, select })
      : kind === "blog"
        ? await db.blogPost.findUnique({ where: { id }, select })
        : page;
  if (!item) return null;
  const events = await db.contentAudit.findMany({
    where: { kind, contentId: id },
    orderBy: { version: "desc" },
    take: 20,
    select: { id: true, action: true, version: true, actorMemberId: true, createdAt: true },
  });
  const members = await db.member.findMany({
    where: { id: { in: events.map((event) => event.actorMemberId) } },
    select: { id: true, displayName: true },
  });
  const names = new Map(members.map((member) => [member.id, member.displayName]));
  return {
    ...item,
    visibility: page?.visibility ?? "PUBLIC",
    navigationLabel: page?.navigationLabel ?? null,
    showInNavigation: page?.showInNavigation ?? false,
    kind,
    history: events.map((event) => ({
      id: event.id,
      action: event.action,
      version: event.version,
      actor: names.get(event.actorMemberId) ?? "成員資料已移除",
      createdAt: event.createdAt.toISOString(),
    })),
  };
});

export const applyContentChange = createServerOnlyFn(async (identity: Identity, input: unknown) => {
  const actor = admin(identity);
  const change: Change = validated(changeSchema, input);
  const db = websiteDb();
  const kind: Kind = change.kind;
  try {
    return await db.$transaction(async (tx) => {
      if (change.action === "create") {
        const data = {
          slug: change.slug,
          title: change.title,
          body: safeBody(change.bodyFormat, change.body),
          bodyFormat: change.bodyFormat,
        };
        const row =
          kind === "news"
            ? await tx.news.create({ data, select: { id: true } })
            : kind === "blog"
              ? await tx.blogPost.create({ data, select: { id: true } })
              : await tx.customPage.create({
                  data: {
                    ...data,
                    visibility: change.visibility ?? "PUBLIC",
                    navigationLabel: change.navigationLabel || null,
                    showInNavigation: change.showInNavigation ?? false,
                  },
                  select: { id: true },
                });
        await tx.contentAudit.create({
          data: { ...actor, kind, contentId: row.id, action: "create", version: 1 },
        });
        return { kind, id: row.id, version: 1 };
      }

      const { id, version } = change;
      if (change.action === "publish") {
        const select = { slug: true, title: true, body: true, bodyFormat: true } as const;
        const row =
          kind === "news"
            ? await tx.news.findUnique({ where: { id }, select })
            : kind === "blog"
              ? await tx.blogPost.findUnique({ where: { id }, select })
              : await tx.customPage.findUnique({ where: { id }, select });
        if (!row) throw new ContentError("CONFLICT");
        validated(
          z.strictObject({
            slug: fields.slug,
            title: fields.title,
            body: fields.body,
            bodyFormat: bodyFormatSchema,
          }),
          row,
        );
        safeBody(row.bodyFormat, row.body);
      }

      const where = {
        id,
        version,
        status: change.action === "unpublish" ? ("PUBLISHED" as const) : ("DRAFT" as const),
      };
      const data =
        change.action === "update"
          ? {
              slug: change.slug,
              title: change.title,
              body: safeBody(change.bodyFormat, change.body),
              bodyFormat: change.bodyFormat,
              version: { increment: 1 },
            }
          : {
              status: change.action === "publish" ? ("PUBLISHED" as const) : ("DRAFT" as const),
              publishedAt: change.action === "publish" ? new Date() : null,
              version: { increment: 1 },
            };
      const result =
        kind === "news"
          ? await tx.news.updateMany({ where, data })
          : kind === "blog"
            ? await tx.blogPost.updateMany({ where, data })
            : await tx.customPage.updateMany({
                where,
                data: {
                  ...data,
                  ...(change.action === "update"
                    ? {
                        ...(change.visibility === undefined
                          ? {}
                          : { visibility: change.visibility }),
                        ...(change.navigationLabel === undefined
                          ? {}
                          : { navigationLabel: change.navigationLabel || null }),
                        ...(change.showInNavigation === undefined
                          ? {}
                          : { showInNavigation: change.showInNavigation }),
                      }
                    : {}),
                },
              });
      if (result.count !== 1) throw new ContentError("CONFLICT");
      await tx.contentAudit.create({
        data: { ...actor, kind, contentId: id, action: change.action, version: version + 1 },
      });
      return { kind, id, version: version + 1 };
    });
  } catch (error) {
    if (error instanceof ContentError) throw error;
    throw new ContentError(failure(error));
  }
});

export const getAdminContent = createServerFn({ method: "GET" })
  .validator(listSchema)
  .handler(async ({ data }) => {
    noStore();
    try {
      return {
        state: "ready" as const,
        ...(await listAdminContent(await currentIdentity(), data)),
      };
    } catch (error) {
      return { state: failure(error), items: [], nextCursor: null };
    }
  });

export const getAdminContentItem = createServerFn({ method: "GET" })
  .validator(readSchema)
  .handler(async ({ data }) => {
    noStore();
    try {
      const item = await readAdminContent(await currentIdentity(), data);
      return item ? { state: "ready" as const, item } : { state: "not-found" as const };
    } catch (error) {
      return { state: failure(error) };
    }
  });

export const changeAdminContent = createServerFn({ method: "POST" })
  .validator(changeSchema)
  .handler(async ({ data }) => {
    noStore();
    try {
      return { ok: true as const, item: await applyContentChange(await currentIdentity(), data) };
    } catch (error) {
      return { ok: false as const, error: failure(error) };
    }
  });

export const previewAdminContent = createServerFn({ method: "POST" })
  .validator(z.strictObject({ body: fields.body, bodyFormat: bodyFormatSchema }))
  .handler(async ({ data }) => {
    noStore();
    try {
      admin(await currentIdentity());
      const body = safeBody(data.bodyFormat, data.body);
      return {
        ok: true as const,
        html: data.bodyFormat === "RICH_HTML" ? body : null,
        text: data.bodyFormat === "PLAIN" ? body : null,
      };
    } catch (error) {
      return { ok: false as const, error: failure(error) };
    }
  });
