import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { DOC_TOPICS } from "./src/features/docs/config";
import { docLinkProblem, findDocLinks } from "./src/features/docs/links";

/**
 * 說明 lives on the docs site; the workspace only links to it. These checks, for the tests and
 * the build: every `<DocLink>` in src/ names a topic and section the workspace knows
 * (`DOC_TOPICS`), and, when the docs repository is checked out beside this one, those topics and
 * sections exist there.
 */
const root = dirname(fileURLToPath(import.meta.url));
const src = join(root, "src");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

export function docLinkUses() {
  return sourceFiles(src).flatMap((path) =>
    findDocLinks(relative(src, path), readFileSync(path, "utf8")),
  );
}

/** Every `<DocLink>` that does not resolve against `DOC_TOPICS`. */
export function checkDocLinks(): string[] {
  return docLinkUses().flatMap((use) => docLinkProblem(use) ?? []);
}

/**
 * The docs repository's `content/site/`, from `HSULAB_DOCS_CONTENT` or a sibling `hsulab-docs`
 * checkout found upward from here (worktrees included); null when there is none.
 */
export function docsSiteContent(): string | null {
  const configured = process.env.HSULAB_DOCS_CONTENT;
  if (configured) return existsSync(configured) ? join(configured, "site") : null;
  for (let dir = root; dir !== dirname(dir); dir = dirname(dir)) {
    const candidate = join(dir, "hsulab-docs", "content", "site");
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/** `DOC_TOPICS` entries the docs repository does not have: a missing file or `{#section}`. */
export function checkAgainstDocsSite(dir: string): string[] {
  return Object.entries(DOC_TOPICS).flatMap(([topic, sections]) => {
    const file = join(dir, `${topic}.md`);
    if (!existsSync(file)) return [`文件站沒有 site/${topic}.md`];
    const ids = new Set(
      [...readFileSync(file, "utf8").matchAll(/\{#([a-z0-9-]+)\}/g)].map((m) => m[1]),
    );
    return sections.filter((id) => !ids.has(id)).map((id) => `文件站的 ${topic} 沒有段落 ${id}`);
  });
}

/** Fails `vite build` on a broken `<DocLink>`; in dev, logs it and carries on. */
export function docsCheck(): Plugin {
  return {
    name: "hsulab-docs-links-check",
    buildStart() {
      const problems = checkDocLinks();
      if (problems.length === 0) return;
      const message = `說明連結有 ${problems.length} 個問題：\n${problems.join("\n")}`;
      if (this.meta.watchMode) this.warn(message);
      else this.error(message);
    },
  };
}
