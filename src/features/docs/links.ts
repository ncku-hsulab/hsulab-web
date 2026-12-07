import { DOC_TOPICS, DOCS_HOME, DOCS_SITE, RENAMED_TOPICS, type DocTopicId } from "./config";

/** Where a DocLink points: a topic, and optionally one of that topic's sections. */
export type DocTarget = {
  [T in DocTopicId]: { topic: T; section?: (typeof DOC_TOPICS)[T][number] };
}[DocTopicId];

/** A topic (and section) on the docs site, by its stable id. */
export function docUrl({ topic, section }: { topic: string; section?: string }): string {
  return `${DOCS_SITE}/t/${encodeURIComponent(topic)}${section ? `#${encodeURIComponent(section)}` : ""}`;
}

/**
 * Where an old in-app 說明 address goes now: `/workspace/docs` to the docs site's 網站管理
 * section, `/workspace/docs/<id>` to that topic. The browser keeps `#段落` across the redirect.
 */
export function movedDocUrl(topic?: string): string {
  if (!topic) return DOCS_HOME;
  return docUrl({ topic: RENAMED_TOPICS[topic] ?? topic });
}

/** The DocLink uses (their topic and section) in a source file, for the checks. */
export function findDocLinks(file: string, code: string) {
  const uses: { file: string; topic: string; section?: string }[] = [];
  for (const match of code.matchAll(/<DocLink\b([^>]*)>/g)) {
    const props = match[1] ?? "";
    const topic = /\btopic="([^"]+)"/.exec(props)?.[1];
    if (!topic) continue;
    uses.push({ file, topic, section: /\bsection="([^"]+)"/.exec(props)?.[1] });
  }
  return uses;
}

/** Why a use does not resolve against the known topics, or null when it does. */
export function docLinkProblem(use: { file: string; topic: string; section?: string }) {
  const sections: readonly string[] | undefined = (DOC_TOPICS as Record<string, readonly string[]>)[
    use.topic
  ];
  if (!sections) return `${use.file}：文件站沒有「${use.topic}」這個主題`;
  if (use.section && !sections.includes(use.section))
    return `${use.file}：「${use.topic}」沒有段落「${use.section}」`;
  return null;
}
