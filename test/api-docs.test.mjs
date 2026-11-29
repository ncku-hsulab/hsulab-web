import assert from "node:assert/strict";
import { test } from "node:test";
import { apiDocsAsset, apiDocsPage } from "../src/features/api/server/docs.server.ts";

test("the API docs page loads only its own scripts under a strict CSP", async () => {
  const response = apiDocsPage();
  assert.equal(response.status, 200);
  const csp = response.headers.get("content-security-policy") ?? "";
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /script-src 'self'(;|$)/);
  assert.match(csp, /connect-src 'self'/);
  const html = await response.text();
  assert.match(html, /<title>HsuLab 網站 API 文件<\/title>/);
  assert.match(html, /data-url="\/api\/v1\/openapi\.json"/);
  const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
  assert.equal(scripts.length, 2);
  assert.equal(html.match(/<script/g)?.length, 2);

  const base = "http://localhost:5173";
  for (const src of scripts) {
    assert.match(src, /^\/api\/v1\/docs\//);
    const asset = apiDocsAsset(new Request(base + src, { headers: { "accept-encoding": "gzip" } }));
    assert.equal(asset.status, 200);
    assert.equal(asset.headers.get("content-encoding"), "gzip");
  }
  const init = await apiDocsAsset(new Request(`${base}/api/v1/docs/init.js`)).text();
  assert.match(init, /hideTestRequestButton: true/);
  assert.match(init, /telemetry: false/);
  assert.equal(apiDocsAsset(new Request(`${base}/api/v1/docs/other.js`)).status, 404);
});
