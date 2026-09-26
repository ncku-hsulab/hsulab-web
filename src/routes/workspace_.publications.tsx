import { createFileRoute, redirect, useBlocker } from "@tanstack/react-router";
import { useRef, useState, type FormEvent } from "react";
import { getPublicAuthStatus } from "../public-auth.functions";
import {
  changePublication,
  confirmPublicationDoi,
  getAdminPublication,
  getAdminPublications,
  getDoiMetadata,
  getPublicationMembers,
  previewPublicationBody,
} from "../publication-admin.functions";
import { ContentEditor } from "../content-editor";
import { WorkspaceHeader } from "../workspace-header";
import { UiSelect } from "../ui-select";
import { useConfirm } from "../ui-confirm";
import contentCss from "../content-admin.css?url";
import publicationCss from "../publication-admin.css?url";
import { requireWorkspaceAccess } from "../workspace-access";
import workspaceCss from "../workspace.css?url";

type Item = Extract<Awaited<ReturnType<typeof getAdminPublication>>, { state: "ready" }>["item"];
type Author = { memberId: string | null; externalName: string | null };
type Status = "all" | "DRAFT" | "PUBLISHED";
const typeLabels = {
  JOURNAL_ARTICLE: "期刊論文",
  CONFERENCE_PAPER: "會議論文",
  RESEARCH: "研究方向",
  RESEARCH_UPDATE: "研究近況",
  PROJECT: "專案／計畫",
} as const;
type PublicationType = keyof typeof typeLabels;
type FilterType = PublicationType | "all";
type DoiPaper = Extract<Awaited<ReturnType<typeof getDoiMetadata>>, { state: "ready" }>["paper"];

const messages: Record<string, string> = {
  FORBIDDEN: "登入或管理權限已失效。請先保存未儲存的資料，再重新登入。",
  INVALID:
    "請檢查必填欄位、正文長度、DOI 與作者資料；網址須為完整 HTTP(S) 網址，進度只接受純文字。",
  CONFLICT: "這筆資料已變更。請重新開啟後再操作。",
  DUPLICATE_DOI: "這個 DOI 已存在。",
  NOT_FOUND: "Crossref 查不到這個 DOI；請檢查字串，或保留手動輸入。",
  RATE_LIMIT: "DOI 查詢太頻繁或來源暫時限流，請稍後再試。",
  UNSUPPORTED: "來源資料不完整或不屬於目前支援的期刊／會議論文，請手動輸入。",
  UNAVAILABLE: "目前無法完成操作，請稍後再試。",
};

function draftFrom(item: Item) {
  return {
    title: item.title,
    venue: item.venue,
    year: String(item.year),
    type: item.type,
    doi: item.doi ?? "",
    summary: item.summary ?? "",
    body: item.body ?? "",
    progress: item.progress ?? "",
    projectUrl: item.projectUrl ?? "",
    authors: item.authors.map(({ memberId, externalName }) => ({ memberId, externalName })),
  };
}

export const Route = createFileRoute("/workspace_/publications")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/publications", "admin"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({
    meta: [{ title: "研究與成果管理 — HsuLab" }, { name: "robots", content: "noindex" }],
    links: [
      { rel: "stylesheet", href: contentCss },
      { rel: "stylesheet", href: publicationCss },
      { rel: "stylesheet", href: workspaceCss },
    ],
  }),
  loader: async () => {
    const [listing, people] = await Promise.all([
      getAdminPublications({ data: { query: "", status: "all", type: "all", cursor: null } }),
      getPublicationMembers(),
    ]);
    const signedIn = listing.state === "ready" || (await getPublicAuthStatus()).signedIn;
    if (listing.state === "FORBIDDEN" && !signedIn)
      throw redirect({
        href: "/auth/login?returnTo=%2Fworkspace%2Fpublications",
        reloadDocument: true,
        headers: { "Cache-Control": "private, no-store" },
      });
    return { listing, people, signedIn };
  },
  component: PublicationAdmin,
});

function PublicationAdmin() {
  const confirm = useConfirm();
  const { listing: initial, people, signedIn } = Route.useLoaderData();
  const [listing, setListing] = useState(initial);
  const [item, setItem] = useState<Item | null>(null);
  const [mode, setMode] = useState<"list" | "create" | "edit">("list");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const [filterType, setFilterType] = useState<FilterType>("all");
  const [applied, setApplied] = useState({
    query: "",
    status: "all" as Status,
    type: "all" as FilterType,
  });
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [title, setTitle] = useState("");
  const [venue, setVenue] = useState("");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [type, setType] = useState<PublicationType>("JOURNAL_ARTICLE");
  const [summary, setSummary] = useState("");
  const [body, setBody] = useState("");
  const [progress, setProgress] = useState("");
  const [projectUrl, setProjectUrl] = useState("");
  const [sourceOpen, setSourceOpen] = useState(false);
  const [previewHtml, setPreviewHtml] = useState("");
  const [doi, setDoi] = useState("");
  const [doiPaper, setDoiPaper] = useState<DoiPaper | null>(null);
  const [authors, setAuthors] = useState<Author[]>([{ memberId: null, externalName: "" }]);
  const [showPreview, setShowPreview] = useState(false);
  const [previewDraft, setPreviewDraft] = useState("");
  const requestNumber = useRef(0);
  const members = people.state === "ready" ? people.members : [];
  const memberNames = new Map(members.map((member) => [member.id, member.displayName]));
  const isPaper = type === "JOURNAL_ARTICLE" || type === "CONFERENCE_PAPER";
  const readOnly = busy || item?.status === "PUBLISHED";
  const current = { title, venue, year, type, doi, summary, body, progress, projectUrl, authors };
  const previewVisible = showPreview && previewDraft === JSON.stringify(current) && !sourceOpen;
  const dirty =
    sourceOpen ||
    (mode === "create"
      ? Boolean(
          title ||
          venue ||
          doi ||
          summary ||
          body ||
          progress ||
          projectUrl ||
          authors.some((author) => author.memberId || author.externalName),
        )
      : item !== null && JSON.stringify(current) !== JSON.stringify(draftFrom(item)));

  useBlocker({ shouldBlockFn: async () => !(await confirmLeave()), enableBeforeUnload: dirty });

  async function confirmLeave() {
    return !dirty || (await confirm("尚有未儲存的資料，確定離開？"));
  }

  async function loadFirst(next: { query: string; status: Status; type: FilterType }) {
    const request = ++requestNumber.current;
    setApplied(next);
    setLoading(true);
    setMessage("");
    try {
      const result = await getAdminPublications({ data: { ...next, cursor: null } });
      if (request === requestNumber.current) setListing(result);
    } catch {
      if (request === requestNumber.current)
        setListing({ state: "UNAVAILABLE", items: [], nextCursor: null });
    } finally {
      if (request === requestNumber.current) setLoading(false);
    }
  }

  async function loadMore() {
    if (listing.state !== "ready" || !listing.nextCursor || loading) return;
    const request = ++requestNumber.current;
    setLoading(true);
    setMessage("");
    try {
      const result = await getAdminPublications({
        data: { ...applied, cursor: listing.nextCursor },
      });
      if (request !== requestNumber.current) return;
      if (result.state === "FORBIDDEN") return setListing(result);
      if (result.state !== "ready") throw new Error("Publication list unavailable");
      setListing((previous) =>
        previous.state === "ready"
          ? { ...result, items: [...previous.items, ...result.items] }
          : result,
      );
    } catch {
      if (request === requestNumber.current) setMessage("無法載入更多發表物，請再試一次。");
    } finally {
      if (request === requestNumber.current) setLoading(false);
    }
  }

  async function refresh() {
    const request = ++requestNumber.current;
    const result = await getAdminPublications({ data: { ...applied, cursor: null } });
    if (request !== requestNumber.current || result.state !== "ready")
      throw new Error("Publication list unavailable");
    setListing(result);
  }

  async function select(id: string): Promise<boolean> {
    setBusy(true);
    setMessage("");
    try {
      const result = await getAdminPublication({ data: { id } });
      if (result.state !== "ready") {
        setMessage(result.state === "not-found" ? "這筆發表物已不存在。" : messages[result.state]);
        if (result.state === "FORBIDDEN")
          setListing({ state: "FORBIDDEN", items: [], nextCursor: null });
        return false;
      }
      const draft = draftFrom(result.item);
      setItem(result.item);
      setTitle(draft.title);
      setVenue(draft.venue);
      setYear(draft.year);
      setType(draft.type);
      setDoi(draft.doi);
      setSummary(draft.summary);
      setBody(draft.body);
      setProgress(draft.progress);
      setProjectUrl(draft.projectUrl);
      setSourceOpen(false);
      setDoiPaper(null);
      setAuthors(draft.authors);
      setShowPreview(false);
      setMode("edit");
      return true;
    } catch {
      setMessage(messages.UNAVAILABLE);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    if (!(await confirmLeave())) return;
    setItem(null);
    setTitle("");
    setVenue("");
    setYear(String(new Date().getFullYear()));
    const nextType = filterType === "all" ? "JOURNAL_ARTICLE" : filterType;
    setType(nextType);
    setSummary("");
    setBody("");
    setProgress("");
    setProjectUrl("");
    setSourceOpen(false);
    setDoi("");
    setDoiPaper(null);
    setAuthors(
      nextType === "JOURNAL_ARTICLE" || nextType === "CONFERENCE_PAPER"
        ? [{ memberId: null, externalName: "" }]
        : [],
    );
    setMessage("");
    setShowPreview(false);
    setMode("create");
  }

  function updateAuthor(index: number, next: Author) {
    setAuthors((previous) =>
      previous.map((author, position) => (position === index ? next : author)),
    );
  }

  function moveAuthor(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= authors.length) return;
    setAuthors((previous) => {
      const next = [...previous];
      [next[index], next[target]] = [next[target]!, next[index]!];
      return next;
    });
  }

  async function lookupDoi() {
    setBusy(true);
    setDoiPaper(null);
    setMessage("");
    try {
      const result = await getDoiMetadata({ data: { doi: doi.trim() } });
      if (result.state !== "ready") return setMessage(messages[result.state]);
      setDoiPaper(result.paper);
    } catch {
      setMessage(messages.INVALID);
    } finally {
      setBusy(false);
    }
  }

  async function verifyDoi() {
    if (!item || dirty || !doiPaper || doiPaper.doi !== item.doi) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await confirmPublicationDoi({ data: { id: item.id, version: item.version } });
      if (!result.ok) return setMessage(messages[result.error]);
      await refresh();
      if (await select(item.id)) setMessage("DOI 已核對，公開頁現在可以顯示連結。");
    } catch {
      setMessage(messages.UNAVAILABLE);
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sourceOpen) return setMessage("請先套用或取消 HTML 來源編輯。 ");
    setBusy(true);
    setMessage("");
    let committed = false;
    try {
      const fields = {
        title,
        venue,
        year: Number(year),
        type,
        doi: doi.trim() || null,
        authors,
        summary: summary.trim() || null,
        body: body || null,
        progress: progress.trim() || null,
        projectUrl: projectUrl.trim() || null,
      };
      const result = item
        ? await changePublication({
            data: { action: "update", id: item.id, version: item.version, ...fields },
          })
        : await changePublication({ data: { action: "create", ...fields } });
      if (!result.ok) return setMessage(messages[result.error]);
      committed = true;
      await refresh();
      if (await select(result.item.id)) setMessage(item ? "草稿已儲存。" : "草稿已建立。");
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
    if (!item || dirty) return;
    if (
      !(await confirm(
        action === "publish" ? "確定發布？發表物會立即出現在公開網站。" : "確定下架？",
      ))
    )
      return;
    setBusy(true);
    setMessage("");
    let committed = false;
    try {
      const result = await changePublication({
        data: { action, id: item.id, version: item.version },
      });
      if (!result.ok) return setMessage(messages[result.error]);
      committed = true;
      await refresh();
      if (await select(item.id)) setMessage(action === "publish" ? "已發布。" : "已下架。");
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
    if (previewVisible) return setShowPreview(false);
    setBusy(true);
    setMessage("");
    try {
      const result = await previewPublicationBody({ data: { body: body || null } });
      if (!result.ok) return setMessage(messages[result.error]);
      setPreviewHtml(result.html);
      setPreviewDraft(JSON.stringify(current));
      setShowPreview(true);
    } catch {
      setMessage(messages.UNAVAILABLE);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="content-admin publication-admin workspace-editor-shell"
      data-editor={mode !== "list"}
    >
      <a className="content-admin__skip" href="#main-content">
        跳到主要內容
      </a>
      <WorkspaceHeader
        current="publications"
        canManageContent={listing.state === "ready"}
        signedIn={signedIn}
      />
      <div className="content-admin__main-wrap">
        <main id="main-content" className="content-admin__main" tabIndex={-1}>
          {listing.state === "FORBIDDEN" ? (
            <div className="content-admin__access">
              <h1>研究與成果管理</h1>
              <p>
                請先以已授權的網站管理員帳號登入。
                <a href="/auth/login?returnTo=%2Fworkspace%2Fpublications">前往登入</a>
              </p>
            </div>
          ) : listing.state !== "ready" ? (
            <div className="content-admin__access">
              <p>發表物暫時無法讀取。</p>
              <button type="button" onClick={() => void loadFirst(applied)}>
                重試
              </button>
            </div>
          ) : (
            <>
              <div className={mode === "list" ? "content-admin__heading" : "sr-only"}>
                <h1>
                  {mode === "list"
                    ? "研究與成果"
                    : `${mode === "create" ? "新增" : "編輯"}${typeLabels[type]}`}
                </h1>
                {mode === "list" && (
                  <button type="button" disabled={busy} onClick={create}>
                    ＋ 新增成果
                  </button>
                )}
              </div>
              {message && (
                <output className="content-admin__message" aria-live="polite">
                  {message}
                </output>
              )}
              {mode === "list" && (
                <nav className="content-admin__categories" aria-label="成果類別">
                  {(["all", ...Object.keys(typeLabels)] as FilterType[]).map((category) => (
                    <button
                      key={category}
                      type="button"
                      aria-current={filterType === category ? "page" : undefined}
                      onClick={() => {
                        setFilterType(category);
                        void loadFirst({ query, status, type: category });
                      }}
                    >
                      {category === "all" ? "全部成果" : typeLabels[category]}
                    </button>
                  ))}
                </nav>
              )}
              <div
                key={mode}
                className={`content-admin__columns ${mode === "list" ? "is-list" : "is-editor"}`}
              >
                {mode === "list" ? (
                  <section aria-label="發表物清單" aria-busy={loading}>
                    <div className="content-admin__list-header">
                      <h2>{filterType === "all" ? "全部成果" : typeLabels[filterType]}</h2>
                      <span>已載入 {listing.items.length} 筆</span>
                    </div>
                    <form
                      className="content-admin__filters"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void loadFirst({ query, status, type: filterType });
                      }}
                    >
                      <label>
                        <span className="sr-only">搜尋標題、摘要、進度、期刊或 DOI</span>
                        <input
                          type="search"
                          value={query}
                          onChange={(event) => setQuery(event.target.value)}
                          placeholder="搜尋標題、摘要、進度或 DOI"
                          maxLength={100}
                        />
                      </label>
                      <label htmlFor="publication-status-filter">
                        <span className="sr-only">發布狀態</span>
                        <UiSelect
                          id="publication-status-filter"
                          aria-label="發布狀態"
                          value={status}
                          onValueChange={(value) => {
                            const next = value as Status;
                            setStatus(next);
                            void loadFirst({ query, status: next, type: filterType });
                          }}
                          options={[
                            { value: "all", label: "全部狀態" },
                            { value: "DRAFT", label: "草稿" },
                            { value: "PUBLISHED", label: "已發布" },
                          ]}
                        />
                      </label>
                      <button type="submit" disabled={loading}>
                        搜尋
                      </button>
                    </form>
                    {loading && (
                      <output className="content-admin__list-status">正在更新清單…</output>
                    )}
                    {listing.items.length === 0 && !loading ? (
                      <p className="content-admin__empty">
                        {applied.query || applied.status !== "all" || applied.type !== "all"
                          ? "沒有符合條件的發表物。"
                          : "尚無發表物。"}
                      </p>
                    ) : (
                      <ul className="content-admin__list">
                        {listing.items.map((entry) => (
                          <li key={entry.id}>
                            <button
                              type="button"
                              disabled={busy || loading}
                              onClick={async () => {
                                if (await confirmLeave()) await select(entry.id);
                              }}
                            >
                              <span>
                                {entry.status === "PUBLISHED" ? "已發布" : "草稿"} · {entry.year} ·{" "}
                                {typeLabels[entry.type]}
                              </span>
                              <strong>{entry.title}</strong>
                              <small>
                                {entry.venue}
                                {entry.progress ? ` · ${entry.progress}` : ""}
                                {entry.doi ? ` · ${entry.doi}` : ""}
                              </small>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {listing.nextCursor && (
                      <div className="content-admin__list-more">
                        <button type="button" disabled={loading} onClick={() => void loadMore()}>
                          載入更多
                        </button>
                      </div>
                    )}
                  </section>
                ) : (
                  <section className="content-admin__editor-pane" aria-label="發表物編輯">
                    <div className="content-admin__editor-head">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          if (busy) return;
                          if (await confirmLeave()) {
                            setMode("list");
                            setItem(null);
                            setSourceOpen(false);
                          }
                        }}
                      >
                        ← 返回成果列表
                      </button>
                      <strong>{`${mode === "create" ? "新增" : "編輯"}${typeLabels[type]}`}</strong>
                      <small>
                        {mode === "create"
                          ? "新草稿"
                          : item?.status === "PUBLISHED"
                            ? "已發布"
                            : "草稿"}
                      </small>
                    </div>
                    {item && (
                      <div className="content-admin__metadata">
                        <span className={item.status === "PUBLISHED" ? "is-published" : ""}>
                          {item.status === "PUBLISHED" ? "已發布" : "草稿"}
                        </span>
                        <span>版本 {item.version}</span>
                        {item.doiVerified && <span>DOI 已核對</span>}
                      </div>
                    )}
                    <form
                      className="content-admin__form publication-admin__edit-layout"
                      onSubmit={(event) => void save(event)}
                    >
                      <div className="publication-admin__document">
                        <label>
                          標題
                          <input
                            value={title}
                            onChange={(event) => setTitle(event.target.value)}
                            required
                            maxLength={300}
                            disabled={busy || item?.status === "PUBLISHED"}
                          />
                        </label>
                        <label>
                          {isPaper ? "論文摘要（選填）" : "簡介"}
                          <textarea
                            value={summary}
                            onChange={(event) => setSummary(event.target.value)}
                            maxLength={2000}
                            rows={3}
                            disabled={readOnly}
                          />
                        </label>
                        <div className="content-admin__body-label">
                          <span id="content-body-label">
                            {isPaper
                              ? "成果補充說明"
                              : type === "RESEARCH_UPDATE"
                                ? "近況與階段成果"
                                : type === "PROJECT"
                                  ? "計畫內容"
                                  : "研究內容"}
                          </span>
                        </div>
                        <ContentEditor
                          key={`${item?.id ?? "new"}:${item?.version ?? 0}`}
                          value={body}
                          onChange={setBody}
                          disabled={readOnly}
                          onSourceModeChange={setSourceOpen}
                        />
                        {sourceOpen && (
                          <p className="content-admin__hint">套用 HTML 來源後才能儲存或預覽。</p>
                        )}
                        {(isPaper || venue || doi) && (
                          <>
                            <label>
                              期刊或會議名稱
                              <input
                                value={venue}
                                onChange={(event) => setVenue(event.target.value)}
                                required={isPaper}
                                maxLength={300}
                                disabled={busy || item?.status === "PUBLISHED"}
                              />
                            </label>
                            <label>
                              DOI（選填）
                              <input
                                value={doi}
                                onChange={(event) => {
                                  setDoi(event.target.value);
                                  setDoiPaper(null);
                                }}
                                placeholder="10.xxxx/xxxxx"
                                maxLength={255}
                                disabled={busy || item?.status === "PUBLISHED"}
                              />
                            </label>
                            <p className="content-admin__hint">
                              未經核對的 DOI 不會在公開頁變成連結；不需 DOI 的會議論文可留空。
                            </p>
                            {doi && (
                              <button
                                type="button"
                                className="publication-admin__add-author"
                                disabled={busy}
                                onClick={() => void lookupDoi()}
                              >
                                從 Crossref 查詢 DOI
                              </button>
                            )}
                            {doiPaper && (
                              <section
                                className="publication-admin__preview"
                                aria-label="Crossref 來源資料"
                              >
                                <small>Crossref 來源資料 · 請與原文核對</small>
                                <h2>{doiPaper.title}</h2>
                                <p>
                                  {doiPaper.year} · {doiPaper.venue}
                                </p>
                                <p>{doiPaper.authors.join(", ")}</p>
                                <div className="publication-admin__doi-actions">
                                  <a
                                    href={`https://api.crossref.org/works/${encodeURIComponent(doiPaper.doi)}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                  >
                                    查看 Crossref 原始紀錄 ↗
                                  </a>
                                  {item?.status !== "PUBLISHED" && (
                                    <button
                                      type="button"
                                      className="publication-admin__add-author"
                                      disabled={busy}
                                      onClick={async () => {
                                        if (
                                          dirty &&
                                          !(await confirm(
                                            "這會覆蓋目前尚未儲存的標題、期刊、年份與作者，確定填入？",
                                          ))
                                        )
                                          return;
                                        setTitle(doiPaper.title);
                                        setVenue(doiPaper.venue);
                                        setYear(String(doiPaper.year));
                                        setType(doiPaper.type);
                                        setDoi(doiPaper.doi);
                                        setAuthors(
                                          doiPaper.authors.map((name) => ({
                                            memberId: null,
                                            externalName: name,
                                          })),
                                        );
                                        setDoiPaper(null);
                                        setMessage("已填入建議；請重新關聯實驗室成員並儲存草稿。");
                                      }}
                                    >
                                      填入建議資料
                                    </button>
                                  )}
                                  {item &&
                                    !item.doiVerified &&
                                    !dirty &&
                                    doiPaper.doi === item.doi && (
                                      <button
                                        type="button"
                                        className="publication-admin__add-author"
                                        disabled={busy}
                                        onClick={() => void verifyDoi()}
                                      >
                                        確認核對此 DOI
                                      </button>
                                    )}
                                </div>
                              </section>
                            )}
                          </>
                        )}
                        <div className="content-admin__body-label">
                          <span id="publication-authors-label">
                            {isPaper ? "作者（依署名順序）" : "參與者（選填，依顯示順序）"}
                          </span>
                          <small>可連結成員或填寫外部作者；用箭頭調整順序。</small>
                        </div>
                        {people.state !== "ready" && (
                          <p className="content-admin__hint">
                            成員名單暫時無法讀取；目前不能新增成員關聯。
                          </p>
                        )}
                        <ol
                          className="publication-admin__authors"
                          aria-labelledby="publication-authors-label"
                        >
                          {authors.map((author, index) => (
                            <li key={index}>
                              <span>{index + 1}.</span>
                              <label htmlFor={`publication-author-source-${index}`}>
                                來源
                                <UiSelect
                                  id={`publication-author-source-${index}`}
                                  aria-label={`第 ${index + 1} 位作者來源`}
                                  value={author.memberId ? "member" : "external"}
                                  onValueChange={(value) =>
                                    updateAuthor(
                                      index,
                                      value === "member"
                                        ? { memberId: members[0]?.id ?? null, externalName: null }
                                        : { memberId: null, externalName: "" },
                                    )
                                  }
                                  disabled={
                                    busy ||
                                    item?.status === "PUBLISHED" ||
                                    (members.length === 0 && !author.memberId)
                                  }
                                  options={[
                                    { value: "external", label: "外部作者" },
                                    ...(members.length > 0 || author.memberId
                                      ? [{ value: "member", label: "實驗室成員" }]
                                      : []),
                                  ]}
                                />
                              </label>
                              {author.memberId ? (
                                <label htmlFor={`publication-author-member-${index}`}>
                                  成員
                                  <UiSelect
                                    id={`publication-author-member-${index}`}
                                    aria-label={`第 ${index + 1} 位作者成員`}
                                    value={author.memberId}
                                    onValueChange={(value) =>
                                      updateAuthor(index, {
                                        memberId: value,
                                        externalName: null,
                                      })
                                    }
                                    disabled={busy || item?.status === "PUBLISHED"}
                                    options={[
                                      ...(members.some((member) => member.id === author.memberId)
                                        ? []
                                        : [
                                            {
                                              value: author.memberId,
                                              label: item?.authors[index]?.displayName ?? "原成員",
                                            },
                                          ]),
                                      ...members.map((member) => ({
                                        value: member.id,
                                        label: member.displayName,
                                      })),
                                    ]}
                                  />
                                </label>
                              ) : (
                                <label>
                                  姓名
                                  <input
                                    value={author.externalName ?? ""}
                                    onChange={(event) =>
                                      updateAuthor(index, {
                                        memberId: null,
                                        externalName: event.target.value,
                                      })
                                    }
                                    required
                                    maxLength={180}
                                    disabled={busy || item?.status === "PUBLISHED"}
                                  />
                                </label>
                              )}
                              <div className="publication-admin__author-actions">
                                <button
                                  type="button"
                                  aria-label={`將第 ${index + 1} 位作者上移`}
                                  disabled={busy || item?.status === "PUBLISHED" || index === 0}
                                  onClick={() => moveAuthor(index, -1)}
                                >
                                  ↑
                                </button>
                                <button
                                  type="button"
                                  aria-label={`將第 ${index + 1} 位作者下移`}
                                  disabled={
                                    busy ||
                                    item?.status === "PUBLISHED" ||
                                    index === authors.length - 1
                                  }
                                  onClick={() => moveAuthor(index, 1)}
                                >
                                  ↓
                                </button>
                                <button
                                  type="button"
                                  aria-label={`移除第 ${index + 1} 位作者`}
                                  disabled={
                                    busy ||
                                    item?.status === "PUBLISHED" ||
                                    (isPaper && authors.length === 1)
                                  }
                                  onClick={() =>
                                    setAuthors((previous) =>
                                      previous.filter((_, position) => position !== index),
                                    )
                                  }
                                >
                                  ×
                                </button>
                              </div>
                            </li>
                          ))}
                        </ol>
                        {item?.status !== "PUBLISHED" && (
                          <button
                            className="publication-admin__add-author"
                            type="button"
                            disabled={busy || authors.length >= 100}
                            onClick={() =>
                              setAuthors((previous) => [
                                ...previous,
                                { memberId: null, externalName: "" },
                              ])
                            }
                          >
                            {isPaper ? "＋ 新增作者" : "＋ 新增參與者"}
                          </button>
                        )}
                      </div>
                      <aside className="publication-admin__properties" aria-label="成果屬性與發布">
                        <h2>屬性與發布</h2>
                        <label htmlFor="publication-type">
                          成果類型
                          <UiSelect
                            id="publication-type"
                            aria-label="成果類型"
                            value={type}
                            disabled={readOnly}
                            onValueChange={(value) => {
                              const next = value as PublicationType;
                              setType(next);
                              if (next !== "JOURNAL_ARTICLE" && next !== "CONFERENCE_PAPER") {
                                setAuthors((previous) =>
                                  previous.filter(
                                    (author) => author.memberId || author.externalName,
                                  ),
                                );
                              }
                            }}
                            options={Object.entries(typeLabels).map(([value, label]) => ({
                              value,
                              label,
                            }))}
                          />
                        </label>
                        <label>
                          {isPaper ? "發表年份" : "年度"}
                          <input
                            type="number"
                            min={1800}
                            max={2100}
                            value={year}
                            onChange={(event) => setYear(event.target.value)}
                            required
                            disabled={readOnly}
                          />
                        </label>
                        {(!isPaper || progress || projectUrl) && (
                          <>
                            <label>
                              進度（純文字）
                              <input
                                value={progress}
                                maxLength={200}
                                disabled={readOnly}
                                onChange={(event) => setProgress(event.target.value)}
                                placeholder="填寫目前階段"
                              />
                            </label>
                            <label>
                              {type === "PROJECT" ? "計畫網址" : "相關網址"}（選填）
                              <input
                                type="url"
                                value={projectUrl}
                                maxLength={2048}
                                disabled={readOnly}
                                onChange={(event) => setProjectUrl(event.target.value)}
                                placeholder="https://"
                              />
                            </label>
                          </>
                        )}
                        {item?.status === "PUBLISHED" && (
                          <p className="content-admin__hint">
                            先下架才能修改；下架後公開頁會立即停止顯示。
                          </p>
                        )}
                        <div className="content-admin__actions">
                          {(!item || item.status === "DRAFT") && (
                            <button
                              className="content-admin__primary"
                              type="submit"
                              disabled={busy || sourceOpen || Boolean(item && !dirty)}
                            >
                              {item ? "儲存變更" : "建立草稿"}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy || sourceOpen}
                            onClick={() => void preview()}
                          >
                            {previewVisible ? "關閉預覽" : "預覽"}
                          </button>
                          {item?.status === "DRAFT" && (
                            <button
                              type="button"
                              disabled={busy || dirty}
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
                        {dirty && <p className="content-admin__hint">有尚未儲存的變更。</p>}
                      </aside>
                    </form>
                    {previewVisible && (
                      <article className="publication-admin__preview">
                        <small>預覽 · 不代表已發布</small>
                        <h2>{title || "未命名發表物"}</h2>
                        <p>
                          {authors
                            .map((author) =>
                              author.memberId
                                ? (memberNames.get(author.memberId) ?? "成員")
                                : author.externalName || "未填作者",
                            )
                            .join(", ")}
                        </p>
                        <p>
                          {typeLabels[type]} · {year}
                          {venue ? ` · ${venue}` : ""}
                        </p>
                        {doi && <p>DOI：{doi}</p>}
                        {summary && <p>{summary}</p>}
                        {progress && <p>進度：{progress}</p>}
                        {projectUrl && <p>網址：{projectUrl}</p>}
                        <div
                          className="publication-admin__body"
                          dangerouslySetInnerHTML={{ __html: previewHtml }}
                        />
                      </article>
                    )}
                    {item && (
                      <details className="content-admin__history">
                        <summary>操作紀錄</summary>
                        <ol>
                          {item.history.map((event, index) => (
                            <li key={`${event.version}:${index}`}>
                              <strong>{event.action}</strong>
                              <span>版本 {event.version}</span>
                              <time dateTime={event.createdAt}>
                                {new Date(event.createdAt).toLocaleString("zh-TW", {
                                  timeZone: "Asia/Taipei",
                                })}
                                （台灣時間）
                              </time>
                            </li>
                          ))}
                        </ol>
                      </details>
                    )}
                  </section>
                )}
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
