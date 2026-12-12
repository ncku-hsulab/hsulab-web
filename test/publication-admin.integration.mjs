import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import {
  applyPublicationChange,
  listAdminPublications,
  lookupPublicationDoi,
  PublicationError,
  readAdminPublication,
  renderPublicationPreview,
  searchPublicationDoi,
  verifyPublicationDoi,
} from "../src/features/publications/server/publication-admin.functions.ts";
import { websiteDb } from "../src/server/db.server.ts";

// Run with: node --import tsx --test test/publication-admin.integration.mjs
const db = websiteDb();
const adminId = randomUUID();
const authorId = randomUUID();
const publicationIds = [];
const actor = {
  state: "authenticated",
  issuer: "https://publication-test.invalid",
  subject: randomUUID(),
  roles: ["admin"],
  member: { id: adminId, displayName: "Publication test admin", title: null },
};

after(async () => {
  try {
    await db.contentAudit.deleteMany({
      where: { kind: "publication", contentId: { in: publicationIds } },
    });
    await db.publication.deleteMany({ where: { id: { in: publicationIds } } });
    await db.member.deleteMany({ where: { id: { in: [authorId, adminId] } } });
  } finally {
    await db.$disconnect();
  }
});

function rejected(code) {
  return (error) => error instanceof PublicationError && error.code === code;
}

test("publication drafts preserve author order, permission, version, and audit", async () => {
  await db.member.createMany({
    data: [
      {
        id: adminId,
        displayName: "Publication test admin",
        centralIssuer: actor.issuer,
        centralSubject: actor.subject,
      },
      { id: authorId, displayName: "Lab author" },
    ],
  });
  const input = {
    action: "create",
    title: "Publication without DOI",
    venue: "Test Conference",
    year: 2025,
    type: "CONFERENCE_PAPER",
    doi: null,
    authors: [
      { memberId: null, externalName: "External researcher" },
      { memberId: authorId, externalName: null },
    ],
  };
  await assert.rejects(
    applyPublicationChange({ ...actor, roles: [] }, input),
    rejected("FORBIDDEN"),
  );
  await assert.rejects(listAdminPublications(null), rejected("SIGNED_OUT"));
  await assert.rejects(listAdminPublications({ state: "unavailable" }), rejected("UNAVAILABLE"));
  await assert.rejects(readAdminPublication(null, { id: authorId }), rejected("SIGNED_OUT"));
  await assert.rejects(
    applyPublicationChange(actor, { ...input, status: "PUBLISHED" }),
    rejected("INVALID"),
  );
  await assert.rejects(
    applyPublicationChange(actor, {
      ...input,
      authors: [{ memberId: authorId, externalName: "Wrong" }],
    }),
    rejected("INVALID"),
  );
  await assert.rejects(
    applyPublicationChange(actor, {
      ...input,
      authors: [{ memberId: randomUUID(), externalName: null }],
    }),
    rejected("INVALID"),
  );
  const created = await applyPublicationChange(actor, input);
  publicationIds.push(created.id);
  assert.equal(created.version, 1);
  const draft = await readAdminPublication(actor, { id: created.id });
  assert.deepEqual(
    draft.authors.map((author) => author.displayName),
    ["External researcher", "Lab author"],
  );
  assert.equal(draft.doi, null);
  assert.ok(
    (await listAdminPublications(actor, { query: "Test Conference" })).items.some(
      (row) => row.id === created.id,
    ),
  );

  const updated = await applyPublicationChange(actor, {
    ...input,
    action: "update",
    id: created.id,
    version: 1,
    authors: [...input.authors].reverse(),
  });
  assert.equal(updated.version, 2);
  assert.deepEqual(
    (await readAdminPublication(actor, { id: created.id })).authors.map(
      (author) => author.displayName,
    ),
    ["Lab author", "External researcher"],
  );
  await assert.rejects(
    applyPublicationChange(actor, { ...input, action: "update", id: created.id, version: 1 }),
    rejected("CONFLICT"),
  );
  const published = await applyPublicationChange(actor, {
    action: "publish",
    id: created.id,
    version: 2,
  });
  assert.equal(published.version, 3);
  assert.equal(
    (await db.publication.findUniqueOrThrow({ where: { id: created.id } })).status,
    "PUBLISHED",
  );
  await assert.rejects(
    applyPublicationChange(actor, { ...input, action: "update", id: created.id, version: 3 }),
    rejected("CONFLICT"),
  );
  await applyPublicationChange(actor, { action: "unpublish", id: created.id, version: 3 });
  const audit = await db.contentAudit.findMany({
    where: { kind: "publication", contentId: created.id },
    orderBy: { version: "asc" },
  });
  assert.deepEqual(
    audit.map((event) => [event.action, event.version]),
    [
      ["create", 1],
      ["update", 2],
      ["publish", 3],
      ["unpublish", 4],
    ],
  );
  assert.ok(audit.every((event) => event.actorMemberId === adminId));

  const uppercase = await applyPublicationChange(actor, {
    ...input,
    title: "DOI case test",
    doi: `10.1234/CASE-${randomUUID()}`,
  });
  publicationIds.push(uppercase.id);
  const normalized = (await readAdminPublication(actor, { id: uppercase.id })).doi;
  assert.equal(normalized, normalized.toLowerCase());
  await assert.rejects(
    applyPublicationChange(actor, {
      ...input,
      title: "Duplicate DOI",
      doi: normalized.toUpperCase(),
    }),
    rejected("DUPLICATE_DOI"),
  );
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async (url) => {
    requests++;
    assert.match(String(url), /^https:\/\/api\.crossref\.org\/works\//);
    // The changed DOI is the one Crossref throttles: the verification is refused, not audited.
    if (String(url).includes("changed")) return new Response("", { status: 429 });
    return Response.json({
      message: {
        DOI: normalized,
        type: "journal-article",
        title: ["Crossref publication"],
        "container-title": ["Research Journal"],
        issued: { "date-parts": [[2025]] },
        author: [{ given: "Lab", family: "Researcher" }],
      },
    });
  };
  try {
    await assert.rejects(
      lookupPublicationDoi({ ...actor, roles: [] }, { doi: normalized }),
      rejected("FORBIDDEN"),
    );
    const metadata = await lookupPublicationDoi(actor, { doi: normalized.toUpperCase() });
    assert.equal(metadata.title, "Crossref publication");
    assert.deepEqual(metadata.authors, ["Lab Researcher"]);
    const verified = await verifyPublicationDoi(actor, { id: uppercase.id, version: 1 });
    assert.equal(verified.version, 2);
    assert.equal(requests, 1, "confirmation should reuse the DOI lookup cache");
    assert.equal((await readAdminPublication(actor, { id: uppercase.id })).doiVerified, true);
    await assert.rejects(
      verifyPublicationDoi(actor, { id: uppercase.id, version: 1 }),
      rejected("CONFLICT"),
    );
    const revised = await applyPublicationChange(actor, {
      ...input,
      action: "update",
      id: uppercase.id,
      version: 2,
      title: "Edited after DOI verification",
      doi: normalized,
    });
    assert.equal(revised.version, 3);
    assert.equal((await readAdminPublication(actor, { id: uppercase.id })).doiVerified, false);
    assert.equal((await verifyPublicationDoi(actor, { id: uppercase.id, version: 3 })).version, 4);
    const changedDoi = await applyPublicationChange(actor, {
      ...input,
      action: "update",
      id: uppercase.id,
      version: 4,
      doi: `10.1234/changed-${randomUUID()}`,
    });
    assert.equal(changedDoi.version, 5);
    assert.equal((await readAdminPublication(actor, { id: uppercase.id })).doiVerified, false);
    await assert.rejects(
      verifyPublicationDoi(actor, { id: uppercase.id, version: 5 }),
      (error) => error?.code === "RATE_LIMIT",
    );
    assert.equal((await readAdminPublication(actor, { id: uppercase.id })).doiVerified, false);
    assert.equal(
      await db.contentAudit.count({
        where: { kind: "publication", contentId: uppercase.id, action: "verify-doi" },
      }),
      2,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("DOI title lookup rejects unauthorized and unbounded queries before contacting Crossref", async () => {
  await assert.rejects(
    searchPublicationDoi({ ...actor, roles: [] }, { title: "A valid paper title" }),
    rejected("FORBIDDEN"),
  );
  for (const title of ["  ", "x".repeat(301)]) {
    await assert.rejects(searchPublicationDoi(actor, { title }), rejected("INVALID"));
  }
});

test("publication search keeps paging beyond the first batch", async () => {
  const prefix = `page-${randomUUID()}`;
  const rows = Array.from({ length: 53 }, (_, index) => ({
    id: randomUUID(),
    title: `${prefix}-${index}`,
    venue: "Paging test",
    year: 2025,
    type: "CONFERENCE_PAPER",
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  }));
  publicationIds.push(...rows.map((row) => row.id));
  await db.publication.createMany({ data: rows });
  const seen = [];
  let cursor = null;
  do {
    const page = await listAdminPublications(actor, { query: prefix, cursor });
    seen.push(...page.items.map((item) => item.id));
    cursor = page.nextCursor;
  } while (cursor);
  assert.equal(seen.length, rows.length);
  assert.equal(new Set(seen).size, rows.length);
});

test("authors' names find outputs, and every sort pages without repeats", async () => {
  const prefix = `sort-${randomUUID()}`;
  const linkedId = randomUUID();
  await db.member.create({
    data: { id: linkedId, displayName: `${prefix} 學姊`, displayNameEn: `${prefix} Senior` },
  });
  try {
    const rows = Array.from({ length: 31 }, (_, index) => ({
      id: randomUUID(),
      title: `${prefix} ${String.fromCharCode(65 + (index % 26))}${index}`,
      venue: "Sort test",
      year: 2000 + (index % 7),
      type: "JOURNAL_ARTICLE",
      updatedAt: new Date(Date.UTC(2026, 0, 1 + (index % 4))),
    }));
    publicationIds.push(...rows.map((row) => row.id));
    await db.publication.createMany({ data: rows });
    await db.publicationAuthor.createMany({
      data: [
        { publicationId: rows[3].id, position: 1, externalName: `${prefix} Outside Coauthor` },
        { publicationId: rows[5].id, position: 1, memberId: linkedId },
      ],
    });
    const find = async (query) =>
      (await listAdminPublications(actor, { query })).items.map((item) => item.id);
    assert.deepEqual(await find(`${prefix} outside`), [rows[3].id]);
    assert.deepEqual(await find(`${prefix} 學姊`), [rows[5].id]);
    assert.deepEqual(await find(`${prefix} senior`), [rows[5].id]);
    const [linked] = (await listAdminPublications(actor, { query: `${prefix} 學姊` })).items;
    assert.deepEqual(linked.authors, [
      { memberId: linkedId, name: `${prefix} 學姊`, hasPhoto: false },
    ]);
    const [external] = (await listAdminPublications(actor, { query: `${prefix} outside` })).items;
    assert.deepEqual(external.authors, [
      { memberId: null, name: `${prefix} Outside Coauthor`, hasPhoto: false },
    ]);

    const byId = new Map(rows.map((row) => [row.id, row]));
    const expected = {
      "year-desc": (a, b) => b.year - a.year || b.updatedAt - a.updatedAt || (a.id < b.id ? 1 : -1),
      "year-asc": (a, b) => a.year - b.year || b.updatedAt - a.updatedAt || (a.id < b.id ? 1 : -1),
      updated: (a, b) => b.updatedAt - a.updatedAt || (a.id < b.id ? 1 : -1),
    };
    for (const sort of ["year-desc", "year-asc", "updated", "title"]) {
      const seen = [];
      let cursor = null;
      do {
        const page = await listAdminPublications(actor, { query: prefix, sort, cursor });
        seen.push(...page.items.map((item) => item.id));
        cursor = page.nextCursor;
      } while (cursor);
      assert.equal(seen.length, rows.length, sort);
      assert.equal(new Set(seen).size, rows.length, sort);
      if (expected[sort])
        assert.deepEqual(
          seen,
          [...rows].sort(expected[sort]).map((row) => row.id),
          sort,
        );
      else {
        // Titles follow the database collation; check the order holds pairwise there.
        const titles = seen.map((id) => byId.get(id).title);
        const ordered = await db.$queryRawUnsafe(
          "SELECT title FROM unnest($1::text[]) AS title ORDER BY title",
          titles,
        );
        assert.deepEqual(
          titles,
          ordered.map((row) => row.title),
          sort,
        );
      }
    }
    await assert.rejects(listAdminPublications(actor, { sort: "random" }), rejected("INVALID"));
  } finally {
    await db.publicationAuthor.deleteMany({ where: { memberId: linkedId } });
    await db.member.delete({ where: { id: linkedId } });
  }
});

test("research and projects validate rich content, URLs, filters, and publication versions", async () => {
  const prefix = `research-${randomUUID()}`;
  const input = {
    action: "create",
    title: prefix,
    venue: "",
    year: 2026,
    type: "RESEARCH",
    doi: null,
    authors: [],
    summary: `Summary ${prefix}`,
    body: '<h2>Research</h2><p onclick="alert(1)">Safe <strong>content</strong><script>alert(1)</script><a href="javascript:alert(1)">unsafe link</a></p>',
    progress: "資料整理中",
    projectUrl: "https://example.org/research",
  };
  await assert.rejects(
    renderPublicationPreview(null, { body: input.body }),
    rejected("SIGNED_OUT"),
  );
  await assert.rejects(
    renderPublicationPreview({ ...actor, roles: [] }, { body: input.body }),
    rejected("FORBIDDEN"),
  );
  await assert.rejects(
    renderPublicationPreview(actor, { body: "<script>alert(1)</script>" }),
    rejected("INVALID"),
  );
  const preview = await renderPublicationPreview(actor, { body: input.body });
  assert.match(preview, /<strong>content<\/strong>/);
  assert.doesNotMatch(preview, /onclick|script|javascript:/i);
  assert.equal(await renderPublicationPreview(actor, { body: null }), "");
  await assert.rejects(applyPublicationChange(null, input), rejected("SIGNED_OUT"));
  await assert.rejects(
    applyPublicationChange({ ...actor, member: null }, input),
    rejected("FORBIDDEN"),
  );
  await assert.rejects(
    applyPublicationChange({ state: "unavailable" }, input),
    rejected("UNAVAILABLE"),
  );
  for (const url of [
    "javascript:alert(1)",
    "data:text/html,hello",
    "//example.org",
    "https://user:secret@example.org",
    "not a url",
  ]) {
    await assert.rejects(
      applyPublicationChange(actor, { ...input, projectUrl: url }),
      rejected("INVALID"),
    );
  }
  for (const invalid of [
    { progress: "<img src=x onerror=alert(1)>" },
    { progress: "bad\u0000text" },
    { body: "x".repeat(80_001) },
    { body: `<p>${"x".repeat(20_001)}</p>` },
    { body: "<script>alert(1)</script>" },
    { summary: "x".repeat(2001) },
    { type: "UNKNOWN" },
    { type: "JOURNAL_ARTICLE" },
    { type: "CONFERENCE_PAPER", venue: "Conference", authors: [] },
  ]) {
    await assert.rejects(
      applyPublicationChange(actor, { ...input, ...invalid }),
      rejected("INVALID"),
    );
  }
  const created = [];
  for (const type of ["RESEARCH", "RESEARCH_UPDATE", "PROJECT"]) {
    const row = await applyPublicationChange(actor, { ...input, type });
    publicationIds.push(row.id);
    created.push(row);
    const draft = await readAdminPublication(actor, { id: row.id });
    assert.equal(draft.type, type);
    assert.equal(draft.summary, input.summary);
    assert.equal(draft.progress, input.progress);
    assert.equal(draft.projectUrl, input.projectUrl);
    assert.match(draft.body, /<strong>content<\/strong>/);
    assert.doesNotMatch(draft.body, /onclick|script|javascript:/i);
    assert.deepEqual(draft.authors, []);
    const stored = await db.publication.findUniqueOrThrow({ where: { id: row.id } });
    assert.equal(stored.body, draft.body, "sanitization must happen before storage");
    const filtered = await listAdminPublications(actor, { query: prefix, type });
    assert.deepEqual(
      filtered.items.map((item) => item.id),
      [row.id],
    );
  }
  const row = created[0];
  const revised = await applyPublicationChange(actor, {
    ...input,
    action: "update",
    id: row.id,
    version: 1,
    progress: `progress-${prefix}`,
    body: "<p>Updated</p>",
  });
  assert.equal(revised.version, 2);
  assert.equal(
    (await listAdminPublications(actor, { query: `progress-${prefix}` })).items[0].id,
    row.id,
  );
  assert.equal(
    (await listAdminPublications(actor, { query: `Summary ${prefix}` })).items.length,
    3,
  );
  await assert.rejects(
    applyPublicationChange(actor, { ...input, action: "update", id: row.id, version: 1 }),
    rejected("CONFLICT"),
  );
  await assert.rejects(
    applyPublicationChange(actor, { action: "publish", id: row.id, version: 1 }),
    rejected("CONFLICT"),
  );
  const published = await applyPublicationChange(actor, { action: "publish", ...revised });
  assert.equal(published.version, 3);
  assert.deepEqual(
    (
      await listAdminPublications(actor, { query: prefix, type: "RESEARCH", status: "PUBLISHED" })
    ).items.map((item) => item.id),
    [row.id],
  );
  assert.equal(
    (await listAdminPublications(actor, { query: prefix, type: "RESEARCH", status: "DRAFT" })).items
      .length,
    0,
  );
  await assert.rejects(
    applyPublicationChange(actor, { ...input, action: "update", ...published }),
    rejected("CONFLICT"),
  );
  const unpublished = await applyPublicationChange(actor, { action: "unpublish", ...published });
  await applyPublicationChange(actor, {
    ...input,
    action: "update",
    ...unpublished,
    summary: null,
    body: "<p></p>",
    progress: null,
    projectUrl: null,
  });
  const cleared = await readAdminPublication(actor, { id: row.id });
  assert.deepEqual(
    [cleared.summary, cleared.body, cleared.progress, cleared.projectUrl],
    [null, null, null, null],
  );
  assert.equal(cleared.version, 5);
  assert.deepEqual(
    cleared.history.map((entry) => entry.action),
    ["update", "unpublish", "publish", "update", "create"],
  );
  await assert.rejects(listAdminPublications(actor, { type: "UNKNOWN" }), rejected("INVALID"));
});

test("showcase is per output: the selection hides it, every author page keeps it", async () => {
  const { listShowcasedOutputs, listHomeOutputs, findPublicOutput } =
    await import("../src/features/publications/server/public-output.server.ts");
  const { readPublicMember } =
    await import("../src/features/members/server/public-members.functions.ts");
  const coauthorId = randomUUID();
  await db.member.upsert({
    where: { id: authorId },
    update: { isListed: true },
    create: { id: authorId, displayName: "Lab author", isListed: true },
  });
  await db.member.create({ data: { id: coauthorId, displayName: "Co-author", isListed: true } });
  try {
    const created = await applyPublicationChange(actor, {
      action: "create",
      title: "Showcase test paper",
      venue: "CLEF 2026 Working Notes",
      year: 2026,
      type: "CONFERENCE_PAPER",
      doi: null,
      volume: " 4283 ",
      issue: "2",
      pages: "4434 - 4454",
      fullTextUrl: "https://ceur-ws.org/Vol-4283/paper326.pdf",
      codeUrl: "https://github.com/example/code",
      authors: [
        { memberId: authorId, externalName: null },
        { memberId: coauthorId, externalName: null },
      ],
    });
    publicationIds.push(created.id);
    const draft = await readAdminPublication(actor, { id: created.id });
    assert.equal(draft.showcased, false, "new outputs start outside the selection");
    assert.equal(draft.pages, "4434–4454");
    assert.deepEqual([draft.volume, draft.issue], ["4283", "2"]);

    // Choosing a draft is allowed, but drafts stay unreadable everywhere.
    let version = (
      await applyPublicationChange(actor, {
        action: "showcase",
        id: created.id,
        version: created.version,
        showcased: true,
      })
    ).version;
    assert.equal(await findPublicOutput(created.id, "zh"), null);
    assert.ok(!(await listShowcasedOutputs("zh")).some((item) => item.id === created.id));

    version = (await applyPublicationChange(actor, { action: "publish", id: created.id, version }))
      .version;
    const shown = (await listShowcasedOutputs("en")).find((item) => item.id === created.id);
    const home = await listHomeOutputs("en");
    const archive = await listShowcasedOutputs("en");
    assert.deepEqual(
      home,
      archive.slice(0, 3).map(({ id, title, type, year, venue, doi, doiVerified, authors }) => ({
        id,
        title,
        type,
        year,
        venue,
        doi,
        doiVerified,
        authors: authors.map(({ name, labMember }) => ({ name, labMember })),
      })),
    );
    assert.ok(shown, "published and showcased: on the outputs page");
    assert.equal(shown.fullTextUrl, "https://ceur-ws.org/Vol-4283/paper326.pdf");
    assert.deepEqual([shown.volume, shown.issue], ["4283", "2"]);
    // Without page text the lists keep the dialog instead of linking to the page.
    assert.equal(shown.hasContent, false);

    // Turning it off removes it from the selection only.
    await assert.rejects(
      applyPublicationChange(
        { ...actor, roles: ["member"] },
        {
          action: "showcase",
          id: created.id,
          version,
          showcased: false,
        },
      ),
      rejected("FORBIDDEN"),
    );
    await assert.rejects(
      applyPublicationChange(actor, {
        action: "showcase",
        id: created.id,
        version: version - 1,
        showcased: false,
      }),
      rejected("CONFLICT"),
    );
    version = (
      await applyPublicationChange(actor, {
        action: "showcase",
        id: created.id,
        version,
        showcased: false,
      })
    ).version;
    for (const locale of ["zh", "en"])
      assert.ok(!(await listShowcasedOutputs(locale)).some((item) => item.id === created.id));
    for (const memberId of [authorId, coauthorId]) {
      const member = await readPublicMember(memberId, "zh");
      const entry = member.publications.find((item) => item.id === created.id);
      assert.ok(entry, "every credited member keeps the output");
      assert.equal(entry.showcased, false);
      assert.equal(entry.codeUrl, "https://github.com/example/code");
    }
    assert.ok(await findPublicOutput(created.id, "en"), "its own page stays readable");

    await applyPublicationChange(actor, {
      action: "showcase",
      id: created.id,
      version,
      showcased: true,
    });
    const back = await readPublicMember(coauthorId, "en");
    assert.equal(back.publications.find((item) => item.id === created.id)?.showcased, true);
    const history = await db.contentAudit.findMany({
      where: { kind: "publication", contentId: created.id },
      orderBy: { version: "asc" },
      select: { action: true },
    });
    assert.deepEqual(
      history.map((entry) => entry.action).filter((action) => action.includes("showcase")),
      ["showcase", "unshowcase", "showcase"],
    );
  } finally {
    await db.contentAudit.deleteMany({
      where: { kind: "publication", contentId: { in: publicationIds } },
    });
    await db.publication.deleteMany({ where: { id: { in: publicationIds } } });
    publicationIds.length = 0;
    await db.member.deleteMany({ where: { id: coauthorId } });
  }
});
