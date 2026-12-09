import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { stripVTControlCharacters } from "node:util";
import { config } from "dotenv";
import pg from "pg";

config({ path: process.env.WEBSITE_ENV_FILE || ".env.local", quiet: true });

const publicPageCache = "public, max-age=60, stale-while-revalidate=300";

async function startPreview(env = {}) {
  const server = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1", "--port", "0"],
    { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ...env } },
  );
  const origin = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Preview server did not start")), 10_000);
    server.stdout.on("data", (chunk) => {
      const match = stripVTControlCharacters(String(chunk)).match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) {
        clearTimeout(timeout);
        resolve(match[0]);
      }
    });
    server.on("exit", (code) => reject(new Error(`Preview exited with ${code}`)));
  });
  return { server, origin };
}

/** A page of the installed workspace that renders content (not blank, not external). */
async function assertWorkspacePage(url, text) {
  assert.ok(
    url.pathname === "/workspace" || url.pathname.startsWith("/workspace/"),
    `${url.href}: ends inside the workspace scope`,
  );
  const response = await fetch(url);
  const final = new URL(response.url);
  assert.ok(final.pathname.startsWith("/workspace/"), `${url.href}: stays in the workspace`);
  assert.equal(response.status, 200, url.href);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html/);
  const html = await response.text();
  assert.ok(html.includes(text), `${url.href}: shows ${text}`);
  assert.match(html, /rel="manifest" href="\/app\/manifest.json"/, `${url.href}: app manifest`);
}

/**
 * 登出 follows every hop a browser would (this site, then Portal's sign-out form when Portal
 * runs locally) and must end on the workspace's own sign-in page saying 已登出.
 */
async function assertLogoutEndsInWorkspace(origin) {
  let response = await fetch(origin + "/auth/logout", {
    method: "POST",
    redirect: "manual",
    headers: { Origin: origin, "Sec-Fetch-Site": "same-origin" },
  });
  assert.equal(response.status, 303);
  let next = new URL(response.headers.get("location"), origin);
  if (next.origin !== new URL(origin).origin) {
    // Portal's sign-out: a page that posts its form (with its xsrf field) back to Portal.
    const page = await fetch(next, { redirect: "manual" }).catch(() => null);
    if (!page) {
      console.warn("Portal is not running; the logout check stops at Portal's sign-out page.");
      assert.equal(next.searchParams.get("state"), "workspace-signed-out");
      next = new URL("/workspace/sign-in?state=workspace-signed-out", origin);
    } else {
      const html = await page.text();
      const cookie = (page.headers.getSetCookie?.() ?? []).map((value) => value.split(";")[0]);
      const action = /<form[^>]*action="([^"]+)"/.exec(html)?.[1];
      assert.ok(action, "Portal's sign-out page has a form that works without the script");
      const fields = new URLSearchParams(
        [...html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/g)].map((m) => [
          m[1],
          m[2],
        ]),
      );
      const confirm = await fetch(new URL(action, next), {
        method: "POST",
        redirect: "manual",
        headers: { cookie: cookie.join("; "), "content-type": "application/x-www-form-urlencoded" },
        body: fields,
      });
      assert.equal(confirm.status, 303);
      next = new URL(confirm.headers.get("location"));
      // Portal returns to this site's registered post-logout address (inside /workspace).
      next = new URL(next.pathname + next.search, origin);
    }
  }
  for (let hop = 0; hop < 5 && !next.pathname.startsWith("/workspace/"); hop++) {
    response = await fetch(next, { redirect: "manual" });
    assert.ok([302, 303, 307].includes(response.status), `${next.href}: redirects on`);
    next = new URL(response.headers.get("location"), origin);
  }
  // Portal's sign-out returns to `state=workspace-signed-out`. Without Portal configured (CI),
  // the logout goes straight to the fallback sign-in page, which reads as 已登出 too.
  assert.ok(
    [
      "/workspace/sign-in?state=workspace-signed-out",
      "/workspace/sign-in?returnTo=%2Fworkspace&signedOut=1",
    ].includes(next.pathname + next.search),
    next.pathname + next.search,
  );
  await assertWorkspacePage(next, "已登出");
  // Older sign-outs (registered home address) still arrive on the signed-out page.
  const legacy = await fetch(origin + "/?state=workspace-signed-out", { redirect: "manual" });
  assert.equal(legacy.status, 303);
  assert.equal(
    legacy.headers.get("location"),
    "/workspace/sign-in?returnTo=%2Fworkspace&signedOut=1",
  );
  // GET never signs out: only the POST handler ends the session.
  const get = await fetch(origin + "/auth/logout", { redirect: "manual" });
  assert.notEqual(get.status, 303, "GET /auth/logout must not sign out");
}

const { server, origin } = await startPreview();
try {
  for (const headers of [
    { Origin: "https://attacker.example" },
    { Origin: origin, "Sec-Fetch-Site": "cross-site" },
    {},
  ]) {
    const response = await fetch(origin + "/_serverFn/not-a-real-function", {
      method: "POST",
      headers,
      body: "{}",
    });
    assert.equal(response.status, 403, "server functions must reject cross-site or unproven POSTs");
    assert.equal(await response.text(), "Forbidden");
  }
  // The versioned API is reachable through the real router, bearer-only, and JSON throughout.
  const schema = await fetch(origin + "/api/v1/rich-text/schema");
  assert.equal(schema.status, 200);
  assert.match(schema.headers.get("cache-control"), /^public/);
  assert.ok((await schema.json()).tags.p, "public rich-text schema");
  const openapi = await fetch(origin + "/api/v1/openapi.json");
  assert.equal((await openapi.json()).openapi, "3.1.0");
  for (const [method, path] of [
    ["GET", "/api/v1/content"],
    ["POST", "/api/v1/content/preview"],
  ]) {
    const response = await fetch(origin + path, {
      method,
      headers: { cookie: "hsulab_website_session_dev=x", "content-type": "application/json" },
      ...(method === "POST" ? { body: '{"body":"x","bodyFormat":"PLAIN"}' } : {}),
    });
    assert.equal(response.status, 401, `${method} ${path}: cookies are not API credentials`);
    assert.equal((await response.json()).error, "unauthorized");
    assert.match(response.headers.get("www-authenticate"), /^Bearer/);
    assert.equal(response.headers.get("access-control-allow-origin"), null);
  }
  const unknown = await fetch(origin + "/api/v1/not-an-endpoint");
  assert.equal(unknown.status, 404);
  assert.equal((await unknown.json()).error, "not_found");
  for (const [path, title, content] of [
    ["/zh", "HsuLab｜國立成功大學 敏求智慧運算學院", "10.1038/s42003-025-07926-y"],
    ["/zh/news", "最新消息 — HsuLab", "消息尚未上架"],
    ["/zh/publications", "出版品與成果 — HsuLab", "10.1007/978-981-96-2064-7_21"],
    ["/zh/research", "研究方向 — HsuLab", "自然語言處理"],
    ["/zh/blogs", "部落格 — HsuLab", "<h1>部落格</h1>"],
    ["/zh/members", "成員 — HsuLab", "<h1>成員</h1>"],
  ]) {
    const response = await fetch(origin + path);
    const html = await response.text();
    assert.equal(response.status, 200, path);
    assert.match(html, /<html lang="zh-Hant">/);
    assert.ok(html.includes(`<title>${title}</title>`), `${path}: title`);
    assert.match(html, /name="description"/);
    assert.match(html, /property="og:title"/);
    assert.ok(
      html.includes(`rel="canonical" href="${process.env.WEBSITE_PUBLIC_ORIGIN}${path}"`),
      `${path}: canonical`,
    );
    assert.ok(
      html.includes(`property="og:url" content="${process.env.WEBSITE_PUBLIC_ORIGIN}${path}"`),
      `${path}: og:url`,
    );
    assert.match(html, /<h1[\s>]/);
    assert.ok(html.includes(content), `${path}: content`);
    for (const href of [
      "/zh/research",
      "/zh/publications",
      "/zh/news",
      "/zh/blogs",
      "/zh/members",
    ]) {
      assert.ok(html.includes(`href="${href}"`), `${path}: missing ${href} navigation`);
    }
    assert.equal((html.match(/href="\/login"/g) ?? []).length, 1, `${path}: public login link`);
    assert.ok(
      html
        .toLowerCase()
        .includes(
          `hreflang="en" href="${process.env.WEBSITE_PUBLIC_ORIGIN}${path.replace(/^\/zh/, "/en")}"`.toLowerCase(),
        ),
      `${path}: English alternate`,
    );
    if (path === "/zh/research") assert.match(html, /跨領域合作/);
    if (path === "/zh") {
      assert.match(html, /id="site-header" data-public-menu-ready="true"/);
      const organizationJsonLd = [
        ...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g),
      ];
      assert.equal(organizationJsonLd.length, 2);
      const [organization, website] = organizationJsonLd.map((match) => JSON.parse(match[1]));
      assert.equal(organization["@type"], "Organization");
      assert.equal(organization.name, "HsuLab");
      assert.equal(organization.url, `${process.env.WEBSITE_PUBLIC_ORIGIN}/zh`);
      assert.equal(organization.parentOrganization.name, "敏求智慧運算學院");
      assert.equal(organization.parentOrganization.parentOrganization.name, "國立成功大學");
      assert.equal(website["@type"], "WebSite");
      assert.match(html, /<meta name="keywords" content="[^"]*NCKU/);
    } else {
      assert.doesNotMatch(html, /"@type":"Organization"/);
    }
  }
  // English interface, language negotiation and links from before language prefixes.
  const english = await (await fetch(origin + "/en/research")).text();
  assert.match(english, /<html lang="en">/);
  assert.ok(english.includes("<title>Research — HsuLab</title>"));
  assert.ok(english.includes('href="/en/publications"'));
  const root = await fetch(origin + "/", {
    redirect: "manual",
    headers: { "Accept-Language": "en-US" },
  });
  assert.equal(root.status, 302);
  assert.equal(new URL(root.headers.get("location"), origin).pathname, "/en");
  const saved = await fetch(origin + "/", {
    redirect: "manual",
    headers: { "Accept-Language": "en-US", Cookie: "hsulab-lang=zh" },
  });
  assert.equal(new URL(saved.headers.get("location"), origin).pathname, "/zh");
  // Addresses without a language follow the visitor's preference and are never cached shared.
  const legacy = await fetch(origin + "/blogs?page=2", {
    redirect: "manual",
    headers: { "Accept-Language": "en;q=1, zh-TW;q=0.5" },
  });
  assert.equal(legacy.status, 302);
  assert.match(legacy.headers.get("vary") ?? "", /Accept-Language/);
  const legacyTarget = new URL(legacy.headers.get("location"), origin);
  assert.equal(legacyTarget.pathname + legacyTarget.search, "/en/blogs?page=2");
  const defaultLegacy = await fetch(origin + "/research", { redirect: "manual" });
  assert.equal(new URL(defaultLegacy.headers.get("location"), origin).pathname, "/zh/research");
  assert.ok(
    english
      .toLowerCase()
      .includes(
        `hreflang="x-default" href="${process.env.WEBSITE_PUBLIC_ORIGIN}/research"`.toLowerCase(),
      ),
    "x-default is the language-neutral address",
  );
  const searchHtml = await (await fetch(origin + "/zh/search?q=StainAI")).text();
  assert.match(searchHtml, /<title>搜尋 — HsuLab<\/title>/);
  assert.match(searchHtml, /name="robots" content="noindex, follow"/);
  assert.match(searchHtml, /StainAI/);
  assert.doesNotMatch(searchHtml, /rel="canonical"/);
  for (const path of ["/zh/news?q=StainAI", "/zh/blogs?page=2"]) {
    const html = await (await fetch(origin + path)).text();
    assert.match(html, /name="robots" content="noindex, follow"/, path);
  }
  const sitemapResponse = await fetch(origin + "/sitemap.xml");
  const sitemap = await sitemapResponse.text();
  assert.equal(sitemapResponse.status, 200);
  assert.match(sitemapResponse.headers.get("content-type") ?? "", /application\/xml/);
  assert.ok(sitemap.includes(`<loc>${process.env.WEBSITE_PUBLIC_ORIGIN}/zh</loc>`));
  assert.ok(sitemap.includes(`<loc>${process.env.WEBSITE_PUBLIC_ORIGIN}/en/research</loc>`));
  assert.ok(
    sitemap.includes(
      `<xhtml:link rel="alternate" hreflang="en" href="${process.env.WEBSITE_PUBLIC_ORIGIN}/en/research"/>`,
    ),
  );
  assert.doesNotMatch(sitemap, /\/workspace|\/auth\//);
  const robotsResponse = await fetch(origin + "/robots.txt");
  const robots = await robotsResponse.text();
  assert.equal(robotsResponse.status, 200);
  assert.ok(robots.includes(`Sitemap: ${process.env.WEBSITE_PUBLIC_ORIGIN}/sitemap.xml`));
  assert.match(robots, /Disallow: \/workspace/);
  const missingResponse = await fetch(origin + "/missing");
  assert.equal(missingResponse.status, 404);
  assert.doesNotMatch(await missingResponse.text(), /rel="canonical"/);
  for (const removed of ["booking-ics", "event-ics"]) {
    assert.equal((await fetch(origin + `/${removed}/${randomUUID()}`)).status, 404);
  }
  for (const path of [
    "/workspace",
    "/workspace/profile",
    "/workspace/content",
    "/workspace/publications",
    "/workspace/members",
  ]) {
    const response = await fetch(origin + path, { redirect: "manual" });
    assert.equal(response.status, 307, `${path}: guest redirect`);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    // The installed workspace never leaves its scope to ask for a sign-in.
    assert.equal(
      response.headers.get("location"),
      `/workspace/sign-in?returnTo=${encodeURIComponent(path)}`,
    );
  }
  await assertLogoutEndsInWorkspace(origin);
  for (const path of [
    "/zh/blogs/not-published",
    "/en/news/not-published",
    "/zh/pages/not-published",
  ])
    assert.equal((await fetch(origin + path)).status, 404, path);
  const homeHtml = await (await fetch(origin + "/zh")).text();
  const publicationHtml = await (await fetch(origin + "/zh/publications")).text();
  for (const doi of [
    "10.1038/s42003-025-07926-y",
    "10.1007/978-981-96-2064-7_21",
    "10.1093/database/baae069",
  ]) {
    const encodedLink = `href="https://doi.org/${encodeURIComponent(doi)}"`;
    assert.ok(homeHtml.includes(encodedLink), `homepage: verified DOI ${doi}`);
    assert.ok(publicationHtml.includes(encodedLink), `publications: verified DOI ${doi}`);
  }
  assert.equal((publicationHtml.match(/href="https:\/\/doi\.org\//g) ?? []).length, 3);
  assert.ok(
    !/href="https:\/\/doi\.org\/10\.\d{4,9}\//.test(publicationHtml),
    "DOI slash must be encoded",
  );
  assert.ok(!publicationHtml.includes("bae010"), "incorrect BioRED DOI must not appear");
  // Lists show the first three authors and "+N more"; the full list ships for expansion.
  for (const name of ["Chao-Hsiung Hsu", "Yi-Yu Hsu", "Be-Ming Chang"])
    assert.ok(publicationHtml.includes(`${name}</span>`), `publications: author ${name}`);
  assert.ok(publicationHtml.includes("等 11 位"), "publications: collapsed author count");
  assert.ok(publicationHtml.includes("Karin Verspoor"), "publications: full author list available");
  assert.match(publicationHtml, /class="output-year__label">2024<\/h2>/);
  const years = [
    ...publicationHtml.matchAll(/<section class="output-year"[\s\S]*?<\/section>/g),
  ].map((match) => match[0]);
  assert.equal((publicationHtml.match(/<li class="output-item"/g) ?? []).length, 3);
  const volleyballYear = years.find((year) => year.includes("Real-Time Action Detection"));
  assert.match(volleyballYear ?? "", /class="output-year__label">2025<\/h2>/);
  assert.match(volleyballYear ?? "", /會議論文/);
  assert.match(homeHtml, /CONFERENCE PAPER/);

  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  const id = randomUUID();
  const blogId = randomUUID();
  const paperId = randomUUID();
  const paperAuthorId = randomUUID();
  const memberId = randomUUID();
  // Public addresses are slugs; the id still answers with a permanent redirect.
  const paperSlug = `2025-no-doi-test-${paperId.slice(0, 8)}`;
  const memberSlug = `visibility-test-${memberId.slice(0, 8)}`;
  const pageId = randomUUID();
  const slug = `html-escape-${id}`;
  const blogSlug = `jsonld-${blogId}`;
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "Post" ("id", "kind", "slug", "title", "body", "status", "publishedAt", "updatedAt")
       VALUES ($1, 'NEWS', $2, $3, $4, 'DRAFT', '2099-01-01', NOW())`,
      [id, slug, '<img src=x onerror="alert(1)">', "Local SSR test"],
    );
    assert.equal((await fetch(origin + `/zh/news/${slug}`)).status, 404);
    assert.ok(!(await (await fetch(origin + "/sitemap.xml")).text()).includes(slug));
    await db.query(`UPDATE "Post" SET "status" = 'PUBLISHED' WHERE "id" = $1`, [id]);
    assert.ok((await (await fetch(origin + "/sitemap.xml")).text()).includes(`/zh/news/${slug}`));
    const updatedHome = await (await fetch(origin + "/zh")).text();
    assert.ok(updatedHome.includes(`href="/zh/news/${slug}"`));
    assert.ok(updatedHome.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
    assert.ok(!updatedHome.includes('<img src=x onerror="alert(1)">'));
    const detailResponse = await fetch(origin + `/zh/news/${slug}`);
    const detailHtml = await detailResponse.text();
    assert.equal(detailResponse.status, 200);
    // Public posts are the same for every visitor (the edit pencil comes after hydration).
    assert.equal(detailResponse.headers.get("cache-control"), publicPageCache);
    assert.doesNotMatch(detailHtml, /class="edit-pencil"/);
    assert.ok(
      detailHtml.includes(
        `rel="canonical" href="${process.env.WEBSITE_PUBLIC_ORIGIN}/zh/news/${slug}"`,
      ),
    );
    assert.ok(
      detailHtml.includes(
        `property="og:url" content="${process.env.WEBSITE_PUBLIC_ORIGIN}/zh/news/${slug}"`,
      ),
    );
    assert.ok(detailHtml.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
    assert.ok(!detailHtml.includes('<img src=x onerror="alert(1)">'));
    await db.query(`UPDATE "Post" SET "bodyFormat" = 'RICH_HTML', "body" = $2 WHERE "id" = $1`, [
      id,
      '<h2>Research update</h2><p><strong>Published</strong> <a href="javascript:alert(1)">bad link</a> <a href="/publications">papers</a><script>alert(1)</script></p>',
    ]);
    const richHtml = await (await fetch(origin + `/zh/news/${slug}`)).text();
    assert.match(richHtml, /<h2 id="section-1">Research update<\/h2>/);
    assert.match(richHtml, /<strong>Published<\/strong>/);
    assert.match(richHtml, /href="\/publications"/);
    assert.doesNotMatch(richHtml, /href="javascript:|<script>alert\(1\)<\/script>/);
    assert.match(richHtml, /Research update Published bad link papers/);
    const blogTitle = '</script><img src=x onerror="alert(1)">';
    await db.query(
      `INSERT INTO "Post" ("id", "kind", "slug", "title", "body", "status", "publishedAt", "updatedAt")
       VALUES ($1, 'BLOG', $2, $3, 'Public blog content', 'PUBLISHED', NOW(), NOW())`,
      [blogId, blogSlug, blogTitle],
    );
    const blogHtml = await (await fetch(origin + `/zh/blogs/${blogSlug}`)).text();
    const blogJsonLd = [
      ...blogHtml.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g),
    ];
    const blogData = blogJsonLd
      .map((match) => JSON.parse(match[1]))
      .find((data) => data["@type"] === "BlogPosting");
    assert.ok(blogData);
    assert.equal(blogData["@type"], "BlogPosting");
    assert.equal(blogData.headline, blogTitle);
    assert.equal(blogData.url, `${process.env.WEBSITE_PUBLIC_ORIGIN}/zh/blogs/${blogSlug}`);
    assert.ok(blogData.datePublished);
    // Published addresses remain permanent redirects to the latest canonical slug.
    for (const [postId, oldSlug, section] of [
      [id, slug, "news"],
      [blogId, blogSlug, "blogs"],
    ]) {
      await db.query('INSERT INTO "PostSlugHistory" ("postId", "slug") VALUES ($1, $2)', [
        postId,
        oldSlug,
      ]);
      await db.query('UPDATE "Post" SET "slug" = $2 WHERE "id" = $1', [postId, `${oldSlug}-moved`]);
      for (const locale of ["zh", "en"]) {
        const moved = await fetch(`${origin}/${locale}/${section}/${oldSlug}`, {
          redirect: "manual",
        });
        assert.equal(moved.status, 301);
        assert.equal(
          new URL(moved.headers.get("location"), origin).pathname,
          `/${locale}/${section}/${oldSlug}-moved`,
        );
        assert.equal(moved.headers.get("cache-control"), "private, no-store");
        await moved.body?.cancel();
      }
    }
    const pageSlug = `page-${pageId}`;
    await db.query(
      `INSERT INTO "CustomPage" ("id", "slug", "title", "body", "status", "updatedAt") VALUES ($1, $2, 'Synthetic moved page', 'Synthetic body', 'PUBLISHED', NOW())`,
      [pageId, pageSlug],
    );
    await db.query('INSERT INTO "PageSlugHistory" ("pageId", "slug") VALUES ($1, $2)', [
      pageId,
      `${pageSlug}-old`,
    ]);
    const movedPage = await fetch(`${origin}/en/pages/${pageSlug}-old`, { redirect: "manual" });
    assert.equal(movedPage.status, 301);
    assert.equal(
      new URL(movedPage.headers.get("location"), origin).pathname,
      `/en/pages/${pageSlug}`,
    );
    await movedPage.body?.cancel();
    const publicPage = await fetch(`${origin}/zh/pages/${pageSlug}`);
    assert.equal(publicPage.status, 200);
    assert.equal(publicPage.headers.get("cache-control"), publicPageCache);
    await publicPage.body?.cancel();
    await db.query(
      `UPDATE "CustomPage" SET "visibility" = 'INTERNAL', "body" = $2 WHERE "id" = $1`,
      [pageId, `Private ${pageId}`],
    );
    const internalPage = await fetch(`${origin}/zh/pages/${pageSlug}`, { redirect: "manual" });
    assert.equal(internalPage.headers.get("cache-control"), "private, no-store");
    await internalPage.body?.cancel();
    const privateHistory = await fetch(`${origin}/zh/pages/${pageSlug}-old`, {
      redirect: "manual",
    });
    assert.equal(privateHistory.status, 404);
    assert.ok(!(await privateHistory.text()).includes(`Private ${pageId}`));
    await db.query(`UPDATE "Post" SET "status" = 'DRAFT' WHERE "id" = $1`, [blogId]);
    const draftBlogResponse = await fetch(origin + `/zh/blogs/${blogSlug}`);
    assert.equal(draftBlogResponse.status, 404);
    assert.equal(draftBlogResponse.headers.get("cache-control"), "private, no-store");
    assert.doesNotMatch(await draftBlogResponse.text(), /"@type":"BlogPosting"/);
    await db.query(
      `INSERT INTO "Publication" ("id", "slug", "title", "venue", "year", "type", "status", "showcased", "publishedAt", "updatedAt")
       VALUES ($1, $3, $2, 'Test Conference', 2025, 'CONFERENCE_PAPER', 'PUBLISHED', true, NOW(), NOW())`,
      [paperId, `No DOI test ${paperId}`, paperSlug],
    );
    await db.query(
      `INSERT INTO "PublicationAuthor" ("id", "publicationId", "position", "externalName")
       VALUES ($1, $2, 1, 'External Author')`,
      [paperAuthorId, paperId],
    );
    const withoutDoi = await (await fetch(origin + "/zh/publications")).text();
    const noDoiArticle = [...withoutDoi.matchAll(/<li class="output-item"([\s\S]*?)<\/li>/g)].find(
      (match) => match[1].includes(paperId),
    );
    assert.ok(noDoiArticle, "published conference paper without DOI must be visible");
    assert.doesNotMatch(noDoiArticle[1], /href="https:\/\/doi\.org\//);
    // Its own page is server-rendered; leaving the selection keeps that page readable.
    const ownPage = await fetch(origin + `/en/publications/${paperSlug}`);
    assert.equal(ownPage.status, 200);
    const byId = await fetch(origin + `/en/publications/${paperId}`, { redirect: "manual" });
    assert.equal(byId.status, 301);
    assert.equal(
      new URL(byId.headers.get("location"), origin).pathname,
      `/en/publications/${paperSlug}`,
    );
    await byId.body?.cancel();
    assert.match(await ownPage.text(), new RegExp(`<h1[^>]*>No DOI test ${paperId}</h1>`));
    await db.query(`UPDATE "Publication" SET "showcased" = false WHERE "id" = $1`, [paperId]);
    assert.ok(!(await (await fetch(origin + "/zh/publications")).text()).includes(paperId));
    assert.equal((await fetch(origin + `/zh/publications/${paperSlug}`)).status, 200);
    await db.query(`UPDATE "Publication" SET "showcased" = true WHERE "id" = $1`, [paperId]);
    const paperData = (html) =>
      [...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
        .flatMap((match) => JSON.parse(match[1])["@graph"] ?? [])
        .filter((item) => item["@type"] === "ScholarlyArticle");
    const article = paperData(withoutDoi).find((item) =>
      item.url.endsWith(`/publications/${paperSlug}`),
    );
    assert.ok(article, "ScholarlyArticle must be in the first HTML response");
    assert.equal(article.headline, `No DOI test ${paperId}`);
    assert.equal(article.datePublished, "2025");
    assert.equal(article.author[0].name, "External Author");
    assert.ok(!("sameAs" in article) && !("identifier" in article));
    assert.ok(
      paperData(withoutDoi).filter((item) => item.sameAs).length === 3,
      "only verified DOI links are included",
    );
    const unsafeTitle = '</script><img src=x onerror="alert(1)">';
    await db.query(
      'UPDATE "Publication" SET "title" = $2, "titleEn" = $3, "doi" = $4 WHERE "id" = $1',
      [paperId, unsafeTitle, "English publication metadata", "10.1234/unverified"],
    );
    const unsafeHtml = await (await fetch(origin + "/zh/publications")).text();
    const unsafeArticle = paperData(unsafeHtml).find((item) =>
      item.url.endsWith(`/publications/${paperSlug}`),
    );
    assert.equal(unsafeArticle.headline, unsafeTitle);
    assert.ok(!("sameAs" in unsafeArticle));
    assert.ok(!unsafeHtml.includes(unsafeTitle), "metadata cannot close the JSON-LD script");
    const englishHtml = await (await fetch(origin + "/en/publications")).text();
    const englishArticle = paperData(englishHtml).find((item) =>
      item.url.endsWith(`/publications/${paperSlug}`),
    );
    assert.equal(englishArticle.headline, "English publication metadata");
    assert.equal(
      englishArticle.url,
      `${process.env.WEBSITE_PUBLIC_ORIGIN}/en/publications/${paperSlug}`,
    );
    await db.query(`UPDATE "Publication" SET "type" = 'PROJECT' WHERE "id" = $1`, [paperId]);
    assert.ok(
      !paperData(await (await fetch(origin + "/zh/publications")).text()).some((item) =>
        item.url.endsWith(`/publications/${paperSlug}`),
      ),
      "project updates must not be called scholarly articles",
    );
    await db.query(
      `UPDATE "Publication" SET "type" = 'CONFERENCE_PAPER', "status" = 'DRAFT' WHERE "id" = $1`,
      [paperId],
    );
    assert.ok(
      !(await (await fetch(origin + "/zh/publications")).text()).includes(paperId),
      "draft publications must not enter SSR or metadata",
    );
    const memberName = `Visibility test ${memberId}`;
    const memberBio = 'Researcher </script><img src=x onerror="alert(1)">';
    await db.query(
      `INSERT INTO "Member" ("id", "slug", "displayName", "bio", "isListed", "updatedAt") VALUES ($1, $4, $2, $3, false, NOW())`,
      [memberId, memberName, memberBio, memberSlug],
    );
    assert.ok(!(await (await fetch(origin + "/zh/members")).text()).includes(memberName));
    assert.equal((await fetch(origin + `/zh/members/${memberSlug}`)).status, 404);
    assert.equal((await fetch(origin + `/zh/members/${memberId}`)).status, 404);
    assert.ok(
      !(await (await fetch(origin + "/sitemap.xml")).text()).includes(`/zh/members/${memberSlug}`),
    );
    await db.query(`UPDATE "Member" SET "isListed" = true WHERE "id" = $1`, [memberId]);
    const membersHtml = await (await fetch(origin + "/zh/members")).text();
    assert.ok(membersHtml.includes(memberName));
    assert.ok(membersHtml.includes(`href="/zh/members/${memberSlug}"`));
    const memberById = await fetch(origin + `/zh/members/${memberId}`, { redirect: "manual" });
    assert.equal(memberById.status, 301);
    assert.equal(
      new URL(memberById.headers.get("location"), origin).pathname,
      `/zh/members/${memberSlug}`,
    );
    await memberById.body?.cancel();
    const memberResponse = await fetch(origin + `/zh/members/${memberSlug}`);
    const memberHtml = await memberResponse.text();
    assert.equal(memberResponse.status, 200);
    assert.ok(memberHtml.includes(`<title>${memberName} — HsuLab</title>`));
    assert.ok(
      memberHtml.includes(
        `rel="canonical" href="${process.env.WEBSITE_PUBLIC_ORIGIN}/zh/members/${memberSlug}"`,
      ),
    );
    const memberJsonLd = [
      ...memberHtml.matchAll(
        /<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g,
      ),
    ];
    const memberData = memberJsonLd
      .map((match) => JSON.parse(match[1]))
      .find((data) => data["@type"] === "Person");
    assert.ok(memberData);
    assert.equal(memberData["@type"], "Person");
    assert.equal(memberData.name, memberName);
    assert.equal(memberData.description, memberBio);
    assert.equal(memberData.url, `${process.env.WEBSITE_PUBLIC_ORIGIN}/zh/members/${memberSlug}`);
    assert.ok(
      (await (await fetch(origin + "/sitemap.xml")).text()).includes(`/zh/members/${memberSlug}`),
    );
    await db.query(`UPDATE "Member" SET "isListed" = false WHERE "id" = $1`, [memberId]);
    const hiddenMemberResponse = await fetch(origin + `/zh/members/${memberSlug}`);
    assert.equal(hiddenMemberResponse.status, 404);
    assert.doesNotMatch(await hiddenMemberResponse.text(), /"@type":"Person"/);
  } finally {
    await db.query('DELETE FROM "CustomPage" WHERE "id" = $1', [pageId]);
    try {
      await db.query('DELETE FROM "Post" WHERE "id" = $1', [id]);
      await db.query('DELETE FROM "Post" WHERE "id" = $1', [blogId]);
      await db.query('DELETE FROM "PublicationAuthor" WHERE "id" = $1', [paperAuthorId]);
      await db.query('DELETE FROM "Publication" WHERE "id" = $1', [paperId]);
      await db.query('DELETE FROM "Member" WHERE "id" = $1', [memberId]);
    } finally {
      await db.end();
    }
  }
} finally {
  server.kill();
}

const outage = await startPreview({
  DATABASE_URL: "postgresql://website_test:unreachable@127.0.0.1:55999/website_test",
  WEBSITE_OIDC_ISSUER: "",
});
try {
  const workspaceResponse = await fetch(outage.origin + "/workspace");
  assert.equal(workspaceResponse.status, 200);
  assert.equal(workspaceResponse.headers.get("cache-control"), "private, no-store");
  for (const [path, unavailable, empty] of [
    ["/zh", "消息資料暫時無法讀取", "消息尚未上架"],
    ["/zh/publications", "出版品資料暫時無法讀取", "出版品尚未上架"],
    ["/zh/blogs", "文章資料暫時無法讀取", "文章尚未上架"],
    ["/zh/news", "文章資料暫時無法讀取", "消息尚未上架"],
    ["/zh/members", "成員資料暫時無法讀取", "公開成員資料尚未上架"],
  ]) {
    const response = await fetch(outage.origin + path);
    const html = await response.text();
    assert.equal(response.status, 200, path);
    assert.ok(html.includes(unavailable), `${path}: outage message`);
    assert.ok(!html.includes(empty), `${path}: outage must not look empty`);
    if (path === "/zh/publications") {
      assert.doesNotMatch(html, /href="https:\/\/doi\.org\//);
      assert.doesNotMatch(html, /"@type":"ScholarlyArticle"/);
    }
  }
  const detailResponse = await fetch(outage.origin + "/zh/news/unavailable");
  assert.equal(detailResponse.status, 500);
  assert.ok((await detailResponse.text()).includes("資料暫時無法讀取"));
  const memberResponse = await fetch(outage.origin + `/zh/members/${randomUUID()}`);
  assert.equal(memberResponse.status, 500);
  assert.ok((await memberResponse.text()).includes("成員資料暫時無法讀取"));
  const sitemapResponse = await fetch(outage.origin + "/sitemap.xml");
  assert.equal(sitemapResponse.status, 503);
  assert.equal(sitemapResponse.headers.get("cache-control"), "no-store");
} finally {
  outage.server.kill();
}
console.log(
  "SSR smoke passed: CSRF, public pages, published/detail states, HTML escaping, DB outage, and 404",
);
