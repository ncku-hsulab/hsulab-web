import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { registerHooks } from "node:module";
import { websiteDb } from "../src/server/db.server.ts";

// Run the real menu query without TanStack's HTTP transport in this Node DB test.
const navigationHooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier === "@tanstack/react-start" &&
      context.parentURL?.endsWith("/page-navigation.functions.ts")
    )
      return {
        url: "data:text/javascript,export const createServerFn=()=>({handler:fn=>fn})",
        shortCircuit: true,
      };
    return nextResolve(specifier, context);
  },
});
const { getPublicPageLinks } =
  await import("../src/features/site/server/page-navigation.functions.ts");
navigationHooks.deregister();

// Run: mise exec -- node --env-file=.env.local --import tsx --test test/menu-pages.integration.mjs
// Only this run's unique slug prefix is created and removed.
const db = websiteDb();
const prefix = `menu-${randomUUID()}`;
const page = (name, data) => ({
  id: randomUUID(),
  slug: `${prefix}-${name}`,
  title: `${prefix} ${name}`,
  body: "Menu fixture",
  status: "PUBLISHED",
  publishedAt: new Date(),
  ...data,
});
const fixtures = [
  page("main-late", { menuPlacement: "MAIN", menuPosition: 900 }),
  page("main-early", { menuPlacement: "MAIN", menuPosition: 0, navigationLabel: "Rules" }),
  page("group-b", { menuPlacement: "GROUP", menuPosition: 1 }),
  page("group-a", { menuPlacement: "GROUP", menuPosition: 1 }),
  page("none", { menuPlacement: "NONE" }),
  page("draft", { menuPlacement: "MAIN", status: "DRAFT", publishedAt: null }),
  page("internal", { menuPlacement: "GROUP", visibility: "INTERNAL" }),
];

before(async () => {
  await db.customPage.createMany({ data: fixtures });
});

after(async () => {
  try {
    await db.customPage.deleteMany({ where: { slug: { startsWith: `${prefix}-` } } });
  } finally {
    await db.$disconnect();
  }
});

test("public menu lists only published public pages that chose a placement, in order", async () => {
  const ours = (await getPublicPageLinks()).filter((item) => item.slug.startsWith(prefix));
  assert.deepEqual(
    ours.map((item) => [item.slug.slice(prefix.length + 1), item.placement]),
    [
      ["main-early", "MAIN"],
      ["group-a", "GROUP"],
      ["group-b", "GROUP"],
      ["main-late", "MAIN"],
    ],
  );
  assert.equal(ours[0].label, "Rules");
  assert.equal(ours[1].label, `${prefix} group-a`);
  assert.deepEqual(Object.keys(ours[0]).sort(), ["label", "placement", "slug"]);
});
