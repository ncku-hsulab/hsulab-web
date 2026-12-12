import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { registerHooks } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { messages } from "../src/lib/i18n/messages.ts";

const hooks = registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".module.css"))
      return { format: "module", source: "export default {}", shortCircuit: true };
    return nextLoad(url, context);
  },
});
const { HomeContent } = await import("../src/features/home/components/home-content.tsx");
hooks.deregister();

const empty = {
  news: { state: "ready", items: [] },
  publications: { state: "ready", items: [] },
};

for (const locale of ["zh", "en"]) {
  test(`homepage serves the title and native research disclosures without motion (${locale})`, () => {
    const html = renderToStaticMarkup(createElement(HomeContent, { data: empty, locale }));
    const doc = JSDOM.fragment(html);
    assert.equal(doc.querySelector("#hero-title").textContent, "HSULAB.");
    assert.ok(doc.querySelector("#loader .loader__skip"));
    assert.equal(doc.querySelectorAll(".hero-title__initial").length, 3);
    assert.ok(doc.querySelector(".loader__lockup[aria-hidden=true] canvas.loader__canvas"));
    const fields = doc.querySelectorAll("#research-accordion details");
    assert.equal(fields.length, 3);
    for (const [index, field] of fields.entries()) {
      assert.equal(field.open, index === 0);
      assert.equal(field.querySelector("[inert], [aria-hidden=true].accordion__body"), null);
      const key = ["vision", "language", "cross"][index];
      const summary = field.querySelector("p").textContent;
      assert.equal(summary, messages[locale].home[key + "Summary"]);
      assert.notEqual(summary, messages[locale].research[key + "Text"]);
    }
    fields[1].querySelector("summary").click();
    assert.equal(fields[1].open, true);
  });

  test(`homepage markup keeps the ids and targets the motion relies on (${locale})`, () => {
    const html = renderToStaticMarkup(createElement(HomeContent, { data: empty, locale }));
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(ids.length, new Set(ids).size, "IDs must be unique");
    for (const [, target] of html.matchAll(/(?:href="#|aria-controls=")([^"]+)"/g)) {
      assert.ok(ids.includes(target), `Missing target: ${target}`);
    }
    assert.equal([...html.matchAll(/<h1\b/g)].length, 1);
    assert.match(html, /<canvas id="hero-canvas"/);
    assert.match(html, /<header[^>]*data-public-menu-ready="true"/);
    assert.ok(html.includes(messages[locale].home.affiliation));
    assert.equal([...html.matchAll(/class="accordion__body"/g)].length, 3);
    assert.equal([...html.matchAll(/data-shape="/g)].length, 3);
    assert.match(html, /class="reveal-scrub"/);
  });
}

test("homepage lists and escapes database text", () => {
  const html = renderToStaticMarkup(
    createElement(HomeContent, {
      locale: "zh",
      data: {
        news: {
          state: "ready",
          items: [
            {
              slug: "a b",
              title: "<img onerror=x>",
              locale: "en",
              publishedAt: "2026-01-02T00:00:00Z",
            },
          ],
        },
        publications: {
          state: "ready",
          items: [
            {
              id: "p1",
              year: 2025,
              type: "CONFERENCE_PAPER",
              venue: "Venue",
              title: "Paper",
              doi: "10.1000/x",
              doiVerified: true,
              authors: ["A", "B", "C", "D"].map((name, i) => ({ name, labMember: i === 0 })),
            },
          ],
        },
      },
    }),
  );
  assert.match(html, /href="\/zh\/news\/a%20b" lang="en"/);
  assert.ok(html.includes("&lt;img onerror=x&gt;"));
  assert.match(html, /CONFERENCE PAPER \/ Venue/);
  assert.match(html, /<strong>A<\/strong>, B, C/);
  assert.match(html, /href="https:\/\/doi.org\/10.1000%2Fx"/);
  assert.equal(messages.zh.home.affiliation, "國立成功大學");
});
