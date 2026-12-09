import assert from "node:assert/strict";
import { test } from "node:test";
import { redirect, notFound } from "@tanstack/react-router";
import { ZodError, z } from "zod";
import { clientVisibleError } from "../src/server/function-errors.ts";

class DomainError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

test("domain refusals keep their stable code and drop any other detail", () => {
  assert.equal(clientVisibleError(new DomainError("FORBIDDEN")).message, "FORBIDDEN");
  // A code carried on the error with a longer message still reaches the client as the code.
  const withDetail = Object.assign(new Error("TOO_LARGE: 9 MB"), { code: "TOO_LARGE" });
  assert.equal(clientVisibleError(withDetail).message, "TOO_LARGE");
  assert.equal(clientVisibleError(new Error("UNAVAILABLE")).message, "UNAVAILABLE");
});

test("database, driver and network errors become UNAVAILABLE with no text from them", () => {
  const prisma = Object.assign(
    new Error(
      "Invalid `prisma.member.update()` invocation: Unique constraint failed on the fields: (`email`)",
    ),
    { code: "P2002" },
  );
  const driver = Object.assign(new Error("connect ECONNREFUSED 10.0.0.5:5432"), {
    code: "ECONNREFUSED",
    errno: -111,
    syscall: "connect",
  });
  for (const error of [prisma, driver, new TypeError("cannot read x"), "plain string", null]) {
    const visible = clientVisibleError(error);
    assert.equal(visible.message, "UNAVAILABLE");
    assert.ok(!/prisma|ECONN|10\.0\.0|email|TypeError/.test(visible.message));
  }
});

test("validation failures answer INVALID; redirects and not-found signals pass through", () => {
  const parsed = z.strictObject({ id: z.string() }).safeParse({ id: 1, extra: true });
  assert.equal(parsed.success, false);
  assert.ok(parsed.error instanceof ZodError);
  assert.equal(clientVisibleError(parsed.error).message, "INVALID");
  // A standard-schema validator (what createServerFn uses) throws its issues as JSON text.
  const issues = new Error(
    JSON.stringify([{ message: "Unrecognized key", path: ["extra"] }], null, 2),
  );
  assert.equal(clientVisibleError(issues).message, "INVALID");
  assert.equal(clientVisibleError(new Error('[{"oops": 1}]')).message, "UNAVAILABLE");
  const redirected = redirect({ to: "/zh" });
  assert.equal(clientVisibleError(redirected), redirected);
  const missing = notFound();
  assert.equal(clientVisibleError(missing), missing);
});
