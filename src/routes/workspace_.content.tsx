import { createFileRoute, Link, redirect, useBlocker } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  changeAdminContent,
  getAdminContent,
  getAdminContentItem,
  previewAdminContent,
} from "../content-admin.functions";
import { ContentEditor } from "../content-editor";
import { getPublicAuthStatus } from "../public-auth.functions";
import { WorkspaceHeader } from "../workspace-header";
import contentCss from "../content-admin.css?url";
import styles from "../content-studio.module.css";
import { requireWorkspaceAccess } from "../workspace-access";
import { UiSelect } from "../ui-select";
import { useConfirm } from "../ui-confirm";
import { Checkbox, Dialog } from "@ariakit/react";

type Item = Extract<Awaited<ReturnType<typeof getAdminContentItem>>, { state: "ready" }>["item"];
type Kind = Item["kind"];
type ListFilters = {
  kind: Kind;
  status: "all" | "DRAFT" | "PUBLISHED";
  query: string;
};
type DraftFields = {
  slug: string;
  title: string;
  body: string;
  visibility: "PUBLIC" | "INTERNAL";
  navigationLabel: string;
  showInNavigation: boolean;
};

const kindNames: Record<Kind, string> = { news: "最新消息", blog: "部落格", page: "自訂頁面" };
const kindPaths: Record<Kind, string> = { news: "news", blog: "blogs", page: "pages" };
const actionNames: Record<string, string> = {
  create: "建立草稿",
  update: "儲存變更",
  publish: "發布",
  unpublish: "下架",
};
const errors: Record<string, string> = {
  FORBIDDEN: "登入或管理權限已失效。未儲存的文字仍在此頁；請先複製保存，再重新登入。",
  INVALID: "內容格式不符，請檢查網址代稱、標題和正文長度。",
  CONFLICT: "資料已被修改或狀態已變更。請重新選取後再操作。",
  DUPLICATE_SLUG: "這個類別已有相同網址代稱，請換一個。",
  UNAVAILABLE: "暫時無法完成操作，請稍後再試。",
};

function editorHtml(item: Item): string {
  if (item.bodyFormat === "RICH_HTML") return item.body;
  const escape = (value: string) =>
    value.replace(
      /[&<>"']/g,
      (character) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[character] ?? character,
    );
  return item.body
    .split(/\n\s*\n/)
    .map((paragraph) => `<p>${escape(paragraph).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

export const Route = createFileRoute("/workspace_/content")({
  beforeLoad: ({ search }) =>
    requireWorkspaceAccess(`/workspace/content?kind=${search.kind}`, "admin"),
  validateSearch: (search: Record<string, unknown>): { kind: Kind } => ({
    kind: search.kind === "news" || search.kind === "page" ? search.kind : "blog",
  }),
  loaderDeps: ({ search }) => ({ kind: search.kind }),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({
    meta: [{ title: "內容管理 — HsuLab" }, { name: "robots", content: "noindex" }],
    links: [{ rel: "stylesheet", href: contentCss }],
  }),
  loader: async ({ deps: { kind } }) => {
    const result = await getAdminContent({
      data: { kind, status: "all", query: "", cursor: null },
    });
    const signedIn = result.state === "ready" || (await getPublicAuthStatus()).signedIn;
    if (result.state === "FORBIDDEN" && !signedIn)
      throw redirect({
        href: `/auth/login?returnTo=${encodeURIComponent(`/workspace/content?kind=${kind}`)}`,
        reloadDocument: true,
        headers: { "Cache-Control": "private, no-store" },
      });
    return { result, signedIn };
  },
  component: ContentRoute,
});

function ContentRoute() {
  const { kind } = Route.useSearch();
  return <ContentAdmin key={kind} kind={kind} />;
}

function ContentAdmin({ kind }: { kind: Kind }) {
  const confirm = useConfirm();
  const { result: initial, signedIn } = Route.useLoaderData();
  const [listing, setListing] = useState(initial);
  const [item, setItem] = useState<Item | null>(null);
  const [mode, setMode] = useState<"list" | "create" | "edit">("list");
  const [statusFilter, setStatusFilter] = useState<"all" | "DRAFT" | "PUBLISHED">("all");
  const [query, setQuery] = useState("");
  const [applied, setApplied] = useState<ListFilters>({ kind, status: "all", query: "" });
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState("");
  const listRequest = useRef(0);
  const [slug, setSlug] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("<p></p>");
  const [visibility, setVisibility] = useState<"PUBLIC" | "INTERNAL">("PUBLIC");
  const [navigationLabel, setNavigationLabel] = useState("");
  const [showInNavigation, setShowInNavigation] = useState(false);
  const [saved, setSaved] = useState<DraftFields | null>(null);
  const [autoSaving, setAutoSaving] = useState(false);
  const [autoError, setAutoError] = useState("");
  const [editorRevision, setEditorRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [previewHtml, setPreviewHtml] = useState("");
  const [previewTitle, setPreviewTitle] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const dirty =
    mode === "edit" &&
    item !== null &&
    saved !== null &&
    (slug !== saved.slug ||
      title !== saved.title ||
      body !== saved.body ||
      visibility !== saved.visibility ||
      navigationLabel !== saved.navigationLabel ||
      showInNavigation !== saved.showInNavigation);
  const autoReady =
    slug.length <= 80 &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) &&
    title.trim().length > 0 &&
    title.trim().length <= 180 &&
    body
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;|&#160;/gi, " ")
      .trim().length > 0 &&
    body.length <= 80_000;
  const unsaved =
    mode === "create"
      ? Boolean(
          slug ||
          title ||
          body !== "<p></p>" ||
          sourceOpen ||
          visibility !== "PUBLIC" ||
          navigationLabel ||
          showInNavigation,
        )
      : mode === "edit" && (dirty || sourceOpen || autoSaving);
  const allItems = listing.state === "ready" ? listing.items : [];

  useBlocker({
    shouldBlockFn: async () => busy || autoSaving || !(await confirmLeave()),
    enableBeforeUnload: false,
  });

  useEffect(() => {
    if (!unsaved) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [unsaved]);

  useEffect(() => {
    if (
      mode !== "edit" ||
      !item ||
      item.status !== "DRAFT" ||
      !dirty ||
      sourceOpen ||
      busy ||
      autoSaving ||
      autoError ||
      !autoReady
    )
      return;
    const draft: DraftFields = { slug, title, body, visibility, navigationLabel, showInNavigation };
    const timer = window.setTimeout(async () => {
      setAutoSaving(true);
      try {
        const result = await changeAdminContent({
          data: {
            action: "update",
            kind: item.kind,
            id: item.id,
            version: item.version,
            ...draft,
            bodyFormat: "RICH_HTML",
          },
        });
        if (!result.ok) {
          setAutoError(errors[result.error]);
          return;
        }
        setItem((current) =>
          current?.id === item.id && current.kind === item.kind
            ? { ...current, ...draft, bodyFormat: "RICH_HTML", version: result.item.version }
            : current,
        );
        setSaved(draft);
      } catch {
        setAutoError("無法確認自動儲存結果。請先複製內容並重新整理，避免覆寫較新版本。");
      } finally {
        setAutoSaving(false);
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [
    mode,
    item,
    dirty,
    slug,
    title,
    body,
    visibility,
    navigationLabel,
    showInNavigation,
    sourceOpen,
    busy,
    autoSaving,
    autoError,
    autoReady,
  ]);

  async function loadFirst(next: ListFilters) {
    const request = ++listRequest.current;
    setApplied(next);
    setListLoading(true);
    setListError("");
    try {
      const result = await getAdminContent({ data: { ...next, cursor: null } });
      if (request === listRequest.current) setListing(result);
    } catch {
      if (request === listRequest.current)
        setListing({ state: "UNAVAILABLE", items: [], nextCursor: null });
    } finally {
      if (request === listRequest.current) setListLoading(false);
    }
  }

  async function loadMore() {
    if (listing.state !== "ready" || !listing.nextCursor || listLoading) return;
    const request = ++listRequest.current;
    setListLoading(true);
    setListError("");
    try {
      const result = await getAdminContent({
        data: { ...applied, cursor: listing.nextCursor },
      });
      if (request !== listRequest.current) return;
      if (result.state === "FORBIDDEN") {
        setListing(result);
        return;
      }
      if (result.state !== "ready") throw new Error("Content page unavailable");
      setListing((current) =>
        request !== listRequest.current
          ? current
          : current.state === "ready"
            ? { ...result, items: [...current.items, ...result.items] }
            : result,
      );
    } catch {
      if (request === listRequest.current) setListError("無法載入更多內容，請再試一次。");
    } finally {
      if (request === listRequest.current) setListLoading(false);
    }
  }

  async function refresh() {
    const request = ++listRequest.current;
    const result = await getAdminContent({ data: { ...applied, cursor: null } });
    if (request !== listRequest.current) throw new Error("Content list changed");
    if (result.state === "FORBIDDEN") setListing(result);
    if (result.state !== "ready") throw new Error("Content list unavailable");
    setListing(result);
  }

  async function select(nextKind: Kind, id: string): Promise<boolean> {
    setBusy(true);
    setMessage("");
    try {
      const result = await getAdminContentItem({ data: { kind: nextKind, id } });
      if (result.state !== "ready") {
        setMessage(result.state === "not-found" ? "這筆內容已不存在。" : errors[result.state]);
        if (result.state === "FORBIDDEN")
          setListing({ state: "FORBIDDEN", items: [], nextCursor: null });
        return false;
      }
      setItem(result.item);
      setSlug(result.item.slug);
      setTitle(result.item.title);
      const html = editorHtml(result.item);
      setBody(html);
      setVisibility(result.item.visibility);
      setNavigationLabel(result.item.navigationLabel ?? "");
      setShowInNavigation(result.item.showInNavigation);
      setSaved({
        slug: result.item.slug,
        title: result.item.title,
        body: html,
        visibility: result.item.visibility,
        navigationLabel: result.item.navigationLabel ?? "",
        showInNavigation: result.item.showInNavigation,
      });
      setAutoError("");
      setEditorRevision((current) => current + 1);
      setMode("edit");
      setSourceOpen(false);
      return true;
    } catch {
      setMessage(errors.UNAVAILABLE);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function confirmLeave(): Promise<boolean> {
    return !unsaved || (await confirm("尚有未儲存的變更，確定離開？"));
  }

  async function newDraft() {
    if (!(await confirmLeave())) return;
    setItem(null);
    setSlug("");
    setTitle("");
    setBody("<p></p>");
    setVisibility("PUBLIC");
    setNavigationLabel("");
    setShowInNavigation(false);
    setSaved(null);
    setAutoError("");
    setMode("create");
    setSourceOpen(false);
    setMessage("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sourceOpen || autoSaving) return;
    setBusy(true);
    setMessage("");
    let committed = false;
    try {
      const result = item
        ? await changeAdminContent({
            data: {
              action: "update",
              kind: item.kind,
              id: item.id,
              version: item.version,
              slug,
              title,
              body,
              bodyFormat: "RICH_HTML",
              visibility,
              navigationLabel,
              showInNavigation,
            },
          })
        : await changeAdminContent({
            data: {
              action: "create",
              kind,
              slug,
              title,
              body,
              bodyFormat: "RICH_HTML",
              visibility,
              navigationLabel,
              showInNavigation,
            },
          });
      if (!result.ok) {
        setMessage(errors[result.error]);
        return;
      }
      committed = true;
      await refresh();
      if (await select(result.item.kind, result.item.id))
        setMessage(item ? "草稿已儲存。" : "草稿已建立。");
    } catch {
      setMessage(
        committed
          ? "已儲存，但清單更新失敗；請重新整理。"
          : "無法確認儲存結果；請先重新整理再重試。",
      );
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(action: "publish" | "unpublish") {
    if (!item || dirty || sourceOpen) return;
    if (
      !(await confirm(
        action === "publish"
          ? "確定發布？公開網站將立即可見。"
          : "確定下架？公開網址將暫時無法閱讀。",
      ))
    )
      return;
    setBusy(true);
    setMessage("");
    let committed = false;
    try {
      const result = await changeAdminContent({
        data: { action, kind: item.kind, id: item.id, version: item.version },
      });
      if (!result.ok) {
        setMessage(errors[result.error]);
        return;
      }
      committed = true;
      await refresh();
      if (await select(result.item.kind, result.item.id))
        setMessage(
          action === "publish" ? "已發布，公開頁現在可閱讀。" : "已下架，公開頁已不再顯示。",
        );
    } catch {
      setMessage(
        committed
          ? "狀態已變更，但清單更新失敗；請重新整理。"
          : "無法確認操作結果；請先重新整理再重試。",
      );
    } finally {
      setBusy(false);
    }
  }

  async function preview() {
    if (sourceOpen) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await previewAdminContent({ data: { body, bodyFormat: "RICH_HTML" } });
      if (!result.ok || !result.html) {
        setMessage(result.ok ? errors.INVALID : errors[result.error]);
        return;
      }
      setPreviewHtml(result.html);
      setPreviewTitle(title || "未命名草稿");
      setPreviewOpen(true);
    } catch {
      setMessage(errors.UNAVAILABLE);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`content-admin ${styles.studio}`}>
      <a className="content-admin__skip" href="#main-content">
        跳到主要內容
      </a>
      <WorkspaceHeader
        current="content"
        canManageContent={listing.state === "ready"}
        signedIn={signedIn}
      >
        <nav className={styles.tabs} aria-label="內容類別">
          {(["blog", "news", "page"] as const).map((entry) => (
            <Link
              key={entry}
              to="/workspace/content"
              search={{ kind: entry }}
              aria-current={kind === entry ? "page" : undefined}
            >
              {kindNames[entry]}
            </Link>
          ))}
        </nav>
      </WorkspaceHeader>
      <main id="main-content" className={styles.main} tabIndex={-1}>
        {listing.state === "FORBIDDEN" ? (
          <div className="content-admin__access">
            <h1>{kindNames[kind]}</h1>
            <p>
              請先以已授權的網站管理員帳號登入。
              <a
                href={`/auth/login?returnTo=${encodeURIComponent(`/workspace/content?kind=${kind}`)}`}
              >
                前往登入
              </a>
            </p>
          </div>
        ) : listing.state !== "ready" ? (
          <div className="content-admin__access">
            <p>內容暫時無法讀取。</p>
            <button type="button" disabled={listLoading} onClick={() => void loadFirst(applied)}>
              {listLoading ? "重新連線中…" : "重試"}
            </button>
          </div>
        ) : mode === "list" ? (
          <section
            className={styles.list}
            aria-labelledby="content-page-title"
            aria-busy={listLoading}
          >
            <div className={styles.listHeading}>
              <h1 id="content-page-title">{kindNames[kind]}</h1>
              <span>已載入 {allItems.length} 筆</span>
              <button
                type="button"
                className="content-admin__primary"
                disabled={busy || listLoading}
                onClick={newDraft}
              >
                ＋ {kind === "blog" ? "撰寫文章" : kind === "news" ? "新增消息" : "建立頁面"}
              </button>
            </div>
            {message && (
              <output className="content-admin__message" aria-live="polite">
                {message}
              </output>
            )}
            <form
              className={styles.filters}
              onSubmit={(event) => {
                event.preventDefault();
                void loadFirst({ kind, status: statusFilter, query });
              }}
            >
              <label>
                <span className="sr-only">搜尋{kindNames[kind]}</span>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="搜尋標題或網址"
                  maxLength={100}
                />
              </label>
              <label htmlFor="content-status-filter">
                <span className="sr-only">篩選發布狀態</span>
                <UiSelect
                  id="content-status-filter"
                  aria-label="篩選發布狀態"
                  value={statusFilter}
                  onValueChange={(value) => {
                    const status = value === "DRAFT" || value === "PUBLISHED" ? value : "all";
                    setStatusFilter(status);
                    void loadFirst({ kind, status, query });
                  }}
                  options={[
                    { value: "all", label: "全部狀態" },
                    { value: "DRAFT", label: "草稿" },
                    { value: "PUBLISHED", label: "已發布" },
                  ]}
                />
              </label>
              <button type="submit" disabled={listLoading}>
                搜尋
              </button>
            </form>
            <output className={styles.listStatus} aria-live="polite">
              {listLoading ? "正在更新清單…" : listError}
            </output>
            {allItems.length === 0 && !listLoading ? (
              <p className={styles.empty}>
                {applied.status !== "all" || applied.query
                  ? "沒有符合條件的內容。"
                  : `尚無${kindNames[kind]}，從右上角新增開始。`}
              </p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <caption className="sr-only">{kindNames[kind]}清單</caption>
                  <thead>
                    <tr>
                      <th scope="col">標題 / 網址</th>
                      <th scope="col">狀態</th>
                      <th scope="col">更新日期</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allItems.map((entry) => (
                      <tr key={entry.id}>
                        <td>
                          <button
                            type="button"
                            className={styles.itemTitle}
                            disabled={busy || listLoading}
                            onClick={async () => {
                              if (await confirmLeave()) void select(entry.kind, entry.id);
                            }}
                          >
                            {entry.title}
                          </button>
                          <small className={styles.path}>
                            /{kindPaths[kind]}/{entry.slug}
                          </small>
                        </td>
                        <td>
                          <span
                            className={
                              entry.status === "PUBLISHED" ? styles.published : styles.draft
                            }
                          >
                            {entry.status === "PUBLISHED" ? "已發布" : "草稿"}
                          </span>
                        </td>
                        <td>
                          <time dateTime={entry.updatedAt}>
                            {new Date(entry.updatedAt).toLocaleDateString("zh-TW", {
                              timeZone: "Asia/Taipei",
                            })}
                          </time>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {listing.nextCursor && (
              <div className={styles.more}>
                <button type="button" disabled={listLoading} onClick={() => void loadMore()}>
                  載入更多
                </button>
              </div>
            )}
          </section>
        ) : (
          <section className={styles.editor} aria-label={`編輯${kindNames[kind]}`} data-kind={kind}>
            <div className={styles.editorBar}>
              <button
                type="button"
                disabled={busy || autoSaving}
                onClick={async () => {
                  if (await confirmLeave()) {
                    setMode("list");
                    setSourceOpen(false);
                    void loadFirst(applied);
                  }
                }}
              >
                ← 返回{kindNames[kind]}
              </button>
              <strong>{item ? `編輯${kindNames[kind]}` : `新增${kindNames[kind]}`}</strong>
              <span>{item ? `版本 ${item.version}` : "新草稿"}</span>
            </div>
            {message && (
              <output className="content-admin__message" aria-live="polite">
                {message}
              </output>
            )}
            <form className={styles.editorLayout} onSubmit={(event) => void save(event)}>
              <div className={styles.document}>
                <div className={styles.writingColumn}>
                  <label className={styles.titleLabel}>
                    <span className="sr-only">{kindNames[kind]}標題</span>
                    <input
                      className={styles.title}
                      value={title}
                      onChange={(event) => {
                        setTitle(event.target.value);
                        setMessage("");
                      }}
                      placeholder={
                        kind === "blog" ? "文章標題" : kind === "news" ? "消息標題" : "頁面標題"
                      }
                      required
                      maxLength={180}
                      disabled={busy || item?.status === "PUBLISHED"}
                    />
                  </label>
                  <span id="content-body-label" className="sr-only">
                    正文
                  </span>
                  <ContentEditor
                    key={item ? `${item.kind}:${item.id}:${editorRevision}` : `new:${kind}`}
                    value={body}
                    onChange={(html) => {
                      setBody(html);
                      setMessage("");
                    }}
                    disabled={busy || item?.status === "PUBLISHED"}
                    onSourceModeChange={setSourceOpen}
                  />
                </div>
              </div>
              <aside className={styles.settings} aria-label={`${kindNames[kind]}設定`}>
                <h2>{kindNames[kind]}設定</h2>
                {kind === "page" && (
                  <>
                    <label htmlFor="content-page-visibility">
                      閱讀權限
                      <UiSelect
                        id="content-page-visibility"
                        aria-label="閱讀權限"
                        value={visibility}
                        disabled={busy || item?.status === "PUBLISHED"}
                        onValueChange={(value) =>
                          setVisibility(value === "INTERNAL" ? "INTERNAL" : "PUBLIC")
                        }
                        options={[
                          { value: "PUBLIC", label: "公開" },
                          { value: "INTERNAL", label: "內部成員" },
                        ]}
                      />
                    </label>
                    <p className="content-admin__hint">
                      內部頁限已登入且綁定成員的帳號，不會出現在公開搜尋與 sitemap。
                    </p>
                    <label>
                      導覽名稱
                      <input
                        value={navigationLabel}
                        maxLength={60}
                        placeholder="預設使用頁面標題"
                        disabled={busy || item?.status === "PUBLISHED"}
                        onChange={(event) => setNavigationLabel(event.target.value)}
                      />
                    </label>
                    <label className={styles.navigationToggle}>
                      <Checkbox
                        className={styles.navigationCheckbox}
                        checked={showInNavigation}
                        disabled={busy || item?.status === "PUBLISHED"}
                        onChange={(event) => setShowInNavigation(event.target.checked)}
                      />
                      顯示於{visibility === "PUBLIC" ? "公開導覽" : "管理首頁"}
                    </label>
                  </>
                )}
                <div className={styles.status}>
                  <span>狀態</span>
                  <strong>{item?.status === "PUBLISHED" ? "已發布" : "草稿"}</strong>
                </div>
                <label className={styles.slug}>
                  網址代稱
                  <input
                    value={slug}
                    onChange={(event) => {
                      setSlug(event.target.value);
                      setMessage("");
                    }}
                    placeholder={
                      kind === "page"
                        ? "about-us"
                        : kind === "news"
                          ? "lab-update"
                          : "article-title"
                    }
                    required
                    maxLength={80}
                    pattern="[a-z0-9]+(-[a-z0-9]+)*"
                    disabled={busy || item?.status === "PUBLISHED"}
                    aria-describedby="content-slug-path"
                  />
                  <small id="content-slug-path">
                    /{kindPaths[kind]}/{slug || "…"}
                  </small>
                </label>
                {item?.status === "PUBLISHED" && (
                  <>
                    <a
                      href={`/${kindPaths[item.kind]}/${item.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      查看公開頁面 ↗
                    </a>
                    <p className="content-admin__hint">
                      已發布內容須先下架才能編輯；下架後公開頁會立即停止顯示。
                    </p>
                  </>
                )}
                <div className="content-admin__actions">
                  {(!item || item.status === "DRAFT") && (
                    <button
                      type="submit"
                      className="content-admin__primary"
                      disabled={busy || autoSaving || sourceOpen || Boolean(item && !dirty)}
                    >
                      {item ? "儲存變更" : "建立草稿"}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy || autoSaving || sourceOpen}
                    onClick={() => void preview()}
                  >
                    預覽
                  </button>
                  {item?.status === "DRAFT" && (
                    <button
                      type="button"
                      disabled={busy || autoSaving || dirty || sourceOpen}
                      onClick={() => void changeStatus("publish")}
                    >
                      發布
                    </button>
                  )}
                  {item?.status === "PUBLISHED" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void changeStatus("unpublish")}
                    >
                      下架
                    </button>
                  )}
                </div>
                {mode === "create" ? (
                  <p className="content-admin__hint">建立草稿後會自動儲存後續變更。</p>
                ) : item?.status === "DRAFT" ? (
                  <output className="content-admin__hint" aria-live="polite">
                    {autoError
                      ? `自動儲存已暫停：${autoError} 請先複製目前文字，再處理錯誤。`
                      : autoSaving
                        ? "正在儲存草稿…"
                        : sourceOpen
                          ? "HTML 來源尚未套用；不會自動儲存。"
                          : dirty
                            ? autoReady
                              ? "有未儲存的變更；停止輸入後會自動儲存。"
                              : "請先完成有效的標題、網址代稱與正文，才能自動儲存。"
                            : "所有變更已儲存。"}
                  </output>
                ) : null}

                {item && (
                  <details className="content-admin__history">
                    <summary>操作紀錄</summary>
                    <p>
                      開啟編輯器時載入的最近 {item.history.length}
                      筆；重新開啟可更新。目前僅供查閱，不能從此還原舊版本。
                    </p>
                    <ol>
                      {item.history.map((event) => (
                        <li key={event.id}>
                          <strong>{actionNames[event.action] ?? event.action}</strong>
                          <span>
                            版本 {event.version} · {event.actor}
                          </span>
                          <time dateTime={event.createdAt}>
                            {new Date(event.createdAt).toLocaleString("zh-TW", {
                              timeZone: "Asia/Taipei",
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}
                            （台灣時間）
                          </time>
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
              </aside>
            </form>
          </section>
        )}
      </main>
      <Dialog
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        unmountOnHide
        className="content-admin__preview"
        aria-label="內容預覽"
        backdrop={<div className="content-admin__preview-backdrop" />}
      >
        <div className="content-admin__preview-top">
          <strong>內容預覽 · 尚未發布</strong>
          <button type="button" onClick={() => setPreviewOpen(false)}>
            關閉
          </button>
        </div>
        <article>
          <h2>{previewTitle}</h2>
          <div
            className="content-admin__preview-body"
            dangerouslySetInnerHTML={{ __html: previewHtml }}
          />
        </article>
      </Dialog>
    </div>
  );
}
