import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";

/** The page; the document it renders is `/api/v1/openapi.json`, public as before. */
export const apiDocsPath = "/api/v1/docs";
const specPath = "/api/v1/openapi.json";

/**
 * The page may run only its own two scripts and connect only to this origin. Scalar adds its
 * styles at runtime, which needs `'unsafe-inline'` for styles (not scripts).
 */
export const apiDocsCsp = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

/**
 * Scalar's single-file browser build, read from the installed package at run time (resolved
 * from the working directory, so the server bundle does not inline 4 MB of it). Its path
 * carries the version, so it can be cached for good.
 */
const scalar = (() => {
  const require = createRequire(join(process.cwd(), "package.json"));
  const dist = dirname(require.resolve("@scalar/api-reference"));
  const { version } = JSON.parse(readFileSync(join(dist, "..", "package.json"), "utf8")) as {
    version: string;
  };
  return {
    file: join(dist, "browser", "standalone.js"),
    path: `${apiDocsPath}/scalar-${version}.js`,
  };
})();

/**
 * Read-only reference: no request client or "test request", no Scalar agent, MCP, telemetry or
 * developer tools. Colours follow the HsuLab palette (moss, paper, lime).
 */
const initScript = `"use strict";
(function () {
  var el = document.getElementById("api-docs");
  window.Scalar.createApiReference(el, {
    url: el.dataset.url,
    localization: { locale: "zh-TW" },
    hideClientButton: true,
    hideTestRequestButton: true,
    showDeveloperTools: "never",
    telemetry: false,
    agent: { disabled: true },
    mcp: { disabled: true },
    documentDownloadType: "json",
    customCss: ${JSON.stringify(`
.light-mode {
  --scalar-background-1: #f6f5f0;
  --scalar-background-2: #eeede6;
  --scalar-background-3: #e4e3da;
  --scalar-color-1: #16241c;
  --scalar-color-2: #3e4b43;
  --scalar-color-3: #6b766f;
  --scalar-color-accent: #213c2e;
  --scalar-background-accent: #cdf04f33;
  --scalar-border-color: #d9d8cf;
}
.dark-mode {
  --scalar-background-1: #111c16;
  --scalar-background-2: #18261e;
  --scalar-background-3: #213c2e;
  --scalar-color-1: #f6f5f0;
  --scalar-color-2: #c9cdc6;
  --scalar-color-3: #949c95;
  --scalar-color-accent: #cdf04f;
  --scalar-background-accent: #cdf04f1f;
  --scalar-border-color: #2a3a31;
}
.light-mode .t-doc__sidebar, .dark-mode .t-doc__sidebar {
  --scalar-sidebar-background-1: var(--scalar-background-1);
  --scalar-sidebar-color-active: var(--scalar-color-accent);
  --scalar-sidebar-item-active-background: var(--scalar-background-accent);
}`)},
  });
})();
`;

const page = `<!doctype html>
<html lang="zh-Hant-TW">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="light dark">
<title>HsuLab 網站 API 文件</title>
</head>
<body>
<noscript>此頁需要 JavaScript。原始規格：<a href="${specPath}">${specPath}</a></noscript>
<div id="api-docs" data-url="${specPath}"></div>
<script src="${scalar.path}"></script>
<script src="${apiDocsPath}/init.js"></script>
</body>
</html>
`;

const baseHeaders = {
  "x-content-type-options": "nosniff",
  "x-robots-tag": "noindex",
  "referrer-policy": "no-referrer",
  "cross-origin-resource-policy": "same-origin",
};

/** `GET /api/v1/docs`: the public API reference page (no credentials involved). */
export function apiDocsPage(): Response {
  return new Response(page, {
    headers: {
      ...baseHeaders,
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-cache",
      "content-security-policy": apiDocsCsp,
      "x-frame-options": "DENY",
    },
  });
}

type Asset = { body: Uint8Array; gzipped: Uint8Array; cache: string };
const init = new TextEncoder().encode(initScript);
const assets = new Map<string, () => Asset>([
  [`${apiDocsPath}/init.js`, () => ({ body: init, gzipped: gzipSync(init), cache: "no-cache" })],
  [
    scalar.path,
    () => {
      const body = readFileSync(scalar.file);
      return { body, gzipped: gzipSync(body), cache: "public, max-age=31536000, immutable" };
    },
  ],
]);
// Read and compressed on first use, so start-up does not pay for a page few people open.
const loaded = new Map<string, Asset>();

/** `GET /api/v1/docs/<file>`: the page's two scripts; anything else is 404. */
export function apiDocsAsset(request: Request): Response {
  const { pathname } = new URL(request.url);
  const load = assets.get(pathname);
  if (!load) return new Response("Not found", { status: 404, headers: baseHeaders });
  let asset = loaded.get(pathname);
  if (!asset) {
    asset = load();
    loaded.set(pathname, asset);
  }
  const gzip = /\bgzip\b/.test(request.headers.get("accept-encoding") ?? "");
  return new Response(new Uint8Array(gzip ? asset.gzipped : asset.body), {
    headers: {
      ...baseHeaders,
      "content-type": "text/javascript; charset=utf-8",
      "cache-control": asset.cache,
      vary: "Accept-Encoding",
      ...(gzip && { "content-encoding": "gzip" }),
    },
  });
}
