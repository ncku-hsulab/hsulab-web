/**
 * 說明 lives on the lab's docs site (repository ncku-hsulab/hsulab-docs), not in the workspace.
 * The workspace only knows topic ids: `${DOCS_SITE}/t/<id>` takes a reader to the topic wherever
 * its section is, so a topic moving section never touches this code.
 */
export const DOCS_SITE = "https://docs.hsulab.net";

/** The docs site's 網站管理 section: where the workspace's 說明文件 entry opens. */
export const DOCS_HOME = `${DOCS_SITE}/site`;

/**
 * The topics the workspace links to, with the sections (`### 名詞 {#id}`) it may point at. Each
 * id is the docs site's file name under `content/site/`; `docs.test.mjs` checks every
 * `<DocLink>` against this list, and against the docs repository when it is checked out beside
 * this one.
 */
export const DOC_TOPICS = {
  booking: ["states", "rules", "events", "availability", "ics", "notifications"],
  posts: ["authors", "states", "posts", "pages", "editor", "publications"],
  profile: ["languages", "photos", "works", "listing"],
  "site-cli": ["commands", "content", "publications", "agents"],
} as const satisfies Record<string, readonly string[]>;

export type DocTopicId = keyof typeof DOC_TOPICS;

/** Old in-app 說明 ids that the docs site names differently. */
export const RENAMED_TOPICS: Record<string, DocTopicId> = { cli: "site-cli" };
