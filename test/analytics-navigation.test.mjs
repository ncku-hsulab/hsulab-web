import assert from "node:assert/strict";
import test from "node:test";
import { Route } from "../src/routes/workspace/analytics.tsx";
import { routeViewKey } from "../src/features/workspace/lib/route-static-data.ts";

test("analytics keeps its shell and report when slow filters cross the router pending threshold", () => {
  const { validateSearch, loaderDeps, staticData, pendingComponent } = Route.options;
  const deps = (query) => loaderDeps({ search: validateSearch(query) });
  const key = (query) =>
    routeViewKey({ routeId: "/workspace/analytics", id: JSON.stringify(deps(query)), staticData });
  // A route placeholder would replace the entire report even with a stable shell key.
  assert.equal(pendingComponent, undefined);
  assert.deepEqual(deps({}), deps({ tab: "search" }));
  for (const query of [
    { days: 7 },
    { view: "audience" },
    { view: "events" },
    { view: "vitals" },
    { page: "/zh" },
  ]) {
    assert.notDeepEqual(deps({}), deps(query));
    assert.equal(key({}), key(query));
  }
});
