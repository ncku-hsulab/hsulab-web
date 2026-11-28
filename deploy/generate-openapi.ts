import { mkdir, readFile, writeFile } from "node:fs/promises";
import { openApiDocument } from "../src/features/api/lib/openapi";

/**
 * Writes the committed OpenAPI document for `/api/v1` (`openapi/website-api.json`), or with
 * `--check` fails when the committed copy differs from what the contract generates.
 */
const target = new URL("../openapi/website-api.json", import.meta.url);
const generated = `${JSON.stringify(openApiDocument(), null, 2)}\n`;

if (process.argv.includes("--check")) {
  const committed = await readFile(target, "utf8").catch(() => null);
  if (committed !== generated) {
    console.error("openapi/website-api.json is out of date; run `bun run openapi:generate`.");
    process.exit(1);
  }
  console.log("openapi/website-api.json is up to date.");
} else {
  await mkdir(new URL("../openapi/", import.meta.url), { recursive: true });
  await writeFile(target, generated);
  console.log("Wrote openapi/website-api.json.");
}
