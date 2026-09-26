import { createFileRoute, redirect, useBlocker } from "@tanstack/react-router";
import { useRef, useState, type FormEvent } from "react";
import { changeMember, getAdminMember, getAdminMembers } from "../member-admin.functions";
import { getPublicAuthStatus } from "../public-auth.functions";
import { WorkspaceHeader } from "../workspace-header";
import contentCss from "../content-admin.css?url";
import memberCss from "../member-admin.css?url";
import { getLinkableAccounts, linkMemberAccount } from "../member-accounts.functions";
import { ContentEditor } from "../content-editor";
import {
  profileDraft,
  profilePayload,
  ProfileContactFields,
  ProfilePreview,
  MemberWorks,
} from "./workspace_.profile";
import styles from "../member-profile.module.css";
import { requireWorkspaceAccess } from "../workspace-access";
import workspaceCss from "../workspace.css?url";
import { UiSelect } from "../ui-select";
import { useConfirm } from "../ui-confirm";

type Item = Extract<Awaited<ReturnType<typeof getAdminMember>>, { state: "ready" }>["item"];
type Visibility = "all" | "listed" | "hidden";

const messages: Record<string, string> = {
  FORBIDDEN: "登入或管理權限已失效。請先保存未儲存資料，再重新登入。",
  INVALID: "請檢查姓名、聯絡資訊、網址與簡介長度。",
  CONFLICT: "成員資料已由其他人修改，請重新開啟再操作。",
  UNAVAILABLE: "目前無法完成操作，請稍後再試。",
};

export const Route = createFileRoute("/workspace_/members")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/members", "admin"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({
    meta: [{ title: "成員管理 — HsuLab" }, { name: "robots", content: "noindex" }],
    links: [
      { rel: "stylesheet", href: contentCss },
      { rel: "stylesheet", href: memberCss },
      { rel: "stylesheet", href: workspaceCss },
    ],
  }),
  loader: async () => {
    const listing = await getAdminMembers({ data: { query: "", visibility: "all", cursor: null } });
    const signedIn = listing.state === "ready" || (await getPublicAuthStatus()).signedIn;
    if (listing.state === "FORBIDDEN" && !signedIn)
      throw redirect({
        href: "/auth/login?returnTo=%2Fworkspace%2Fmembers",
        reloadDocument: true,
        headers: { "Cache-Control": "private, no-store" },
      });
    return { listing, signedIn };
  },
  component: MemberAdmin,
});

function MemberAdmin() {
  const confirm = useConfirm();
  const { listing: initial, signedIn } = Route.useLoaderData();
  const [listing, setListing] = useState(initial);
  const [item, setItem] = useState<Item | null>(null);
  const [mode, setMode] = useState<"list" | "create" | "edit">("list");
  const [query, setQuery] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("all");
  const [applied, setApplied] = useState({ query: "", visibility: "all" as Visibility });
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [title, setTitle] = useState("");
  const [draft, setDraft] = useState(() => profileDraft());
  const [sourceOpen, setSourceOpen] = useState(false);
  const [accountQuery, setAccountQuery] = useState("");
  const [accounts, setAccounts] = useState<Awaited<ReturnType<typeof getLinkableAccounts>> | null>(
    null,
  );
  const [selectedAccount, setSelectedAccount] = useState("");
  const [accountBusy, setAccountBusy] = useState(false);
  const [isListed, setIsListed] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const requestNumber = useRef(0);
  const dirty =
    mode === "create"
      ? Boolean(
          displayName ||
          title ||
          sourceOpen ||
          JSON.stringify(draft) !== JSON.stringify(profileDraft()) ||
          isListed,
        )
      : item !== null &&
        (displayName !== item.displayName ||
          title !== (item.title ?? "") ||
          sourceOpen ||
          JSON.stringify(draft) !== JSON.stringify(profileDraft(item)) ||
          isListed !== item.isListed);

  useBlocker({ shouldBlockFn: async () => !(await confirmLeave()), enableBeforeUnload: dirty });

  async function confirmLeave() {
    return !dirty || (await confirm("尚有未儲存的資料，確定離開？"));
  }

  async function loadFirst(next: { query: string; visibility: Visibility }) {
    const request = ++requestNumber.current;
    setApplied(next);
    setLoading(true);
    setMessage("");
    try {
      const result = await getAdminMembers({ data: { ...next, cursor: null } });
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
      const result = await getAdminMembers({ data: { ...applied, cursor: listing.nextCursor } });
      if (request !== requestNumber.current) return;
      if (result.state === "FORBIDDEN") return setListing(result);
      if (result.state !== "ready") throw new Error("Member list unavailable");
      setListing((previous) =>
        previous.state === "ready"
          ? { ...result, items: [...previous.items, ...result.items] }
          : result,
      );
    } catch {
      if (request === requestNumber.current) setMessage("無法載入更多成員，請再試一次。");
    } finally {
      if (request === requestNumber.current) setLoading(false);
    }
  }

  async function refresh() {
    const request = ++requestNumber.current;
    const result = await getAdminMembers({ data: { ...applied, cursor: null } });
    if (request !== requestNumber.current || result.state !== "ready")
      throw new Error("Member list unavailable");
    setListing(result);
  }

  async function select(id: string): Promise<boolean> {
    setBusy(true);
    setMessage("");
    try {
      const result = await getAdminMember({ data: { id } });
      if (result.state !== "ready") {
        setMessage(
          result.state === "not-found" ? "這筆成員資料已不存在。" : messages[result.state],
        );
        if (result.state === "FORBIDDEN")
          setListing({ state: "FORBIDDEN", items: [], nextCursor: null });
        return false;
      }
      setItem(result.item);
      setDisplayName(result.item.displayName);
      setTitle(result.item.title ?? "");
      setDraft(profileDraft(result.item));
      setSourceOpen(false);
      setAccounts(null);
      setSelectedAccount("");
      setAccountQuery("");
      setIsListed(result.item.isListed);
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
    setDisplayName("");
    setTitle("");
    setDraft(profileDraft());
    setSourceOpen(false);
    setIsListed(false);
    setShowPreview(false);
    setMessage("");
    setMode("create");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    let committed = false;
    try {
      const fields = {
        displayName,
        title: title.trim() || null,
        bio: item?.bio ?? null,
        ...profilePayload(draft, profileDraft(item ?? undefined)),
        isListed,
      };
      const result = item
        ? await changeMember({
            data: { action: "update", id: item.id, version: item.version, ...fields },
          })
        : await changeMember({ data: { action: "create", ...fields } });
      if (!result.ok) return setMessage(messages[result.error]);
      committed = true;
      await refresh();
      if (await select(result.item.id)) setMessage(item ? "成員資料已更新。" : "成員已建立。");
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

  async function searchAccounts(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAccountBusy(true);
    setSelectedAccount("");
    try {
      setAccounts(await getLinkableAccounts({ data: { query: accountQuery.trim() } }));
    } catch {
      setAccounts({ state: "UNAVAILABLE", items: [] });
    } finally {
      setAccountBusy(false);
    }
  }

  async function bindAccount(subject: string | null) {
    if (!item || dirty || busy || accountBusy) return;
    if (!(await confirm(subject ? "確定將所選帳號綁定至這位成員？" : "確定解除此成員的帳號綁定？")))
      return;
    setBusy(true);
    setMessage("");
    let committed = false;
    try {
      const result = await linkMemberAccount({
        data: { id: item.id, version: item.version, subject },
      });
      if (!result.ok)
        return setMessage(messages[result.error] ?? "帳號無法綁定，可能已被使用。請重新搜尋再試。");
      committed = true;
      if (!(await select(item.id))) {
        setMessage("帳號關聯已更新，但重新讀取失敗；請重新整理。");
        return;
      }
      await refresh();
      setMessage(subject ? "帳號已綁定。" : "帳號綁定已解除。");
    } catch {
      setMessage(
        committed
          ? "帳號關聯已更新，但清單更新失敗；請重新整理。"
          : "無法確認帳號關聯結果；請重新整理後再操作。",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="content-admin member-admin workspace-editor-shell"
      data-editor={mode !== "list"}
    >
      <a className="content-admin__skip" href="#main-content">
        跳到主要內容
      </a>
      <WorkspaceHeader
        current="members"
        canManageContent={listing.state === "ready"}
        signedIn={signedIn}
      />
      <div className="content-admin__main-wrap">
        <main id="main-content" className="content-admin__main" tabIndex={-1}>
          {listing.state === "FORBIDDEN" ? (
            <div className="content-admin__access">
              <h1>成員管理</h1>
              <p>
                請先以已授權的網站管理員帳號登入。
                <a href="/auth/login?returnTo=%2Fworkspace%2Fmembers">前往登入</a>
              </p>
            </div>
          ) : listing.state !== "ready" ? (
            <div className="content-admin__access">
              <p>成員資料暫時無法讀取。</p>
              <button type="button" onClick={() => void loadFirst(applied)}>
                重試
              </button>
            </div>
          ) : (
            <>
              <div className={mode === "list" ? "content-admin__heading" : "sr-only"}>
                <h1>
                  {mode === "list" ? "成員管理" : mode === "create" ? "新增成員" : "編輯成員"}
                </h1>
                {mode === "list" && (
                  <button type="button" disabled={busy} onClick={create}>
                    ＋ 新增成員
                  </button>
                )}
              </div>
              {message && (
                <output className="content-admin__message" aria-live="polite">
                  {message}
                </output>
              )}
              <div
                key={mode}
                className={`content-admin__columns ${mode === "list" ? "is-list" : "is-editor"}`}
              >
                {mode === "list" ? (
                  <section aria-label="成員清單" aria-busy={loading}>
                    <div className="content-admin__list-header">
                      <h2>成員</h2>
                      <span>已載入 {listing.items.length} 筆</span>
                    </div>
                    <form
                      className="content-admin__filters"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void loadFirst({ query, visibility });
                      }}
                    >
                      <label>
                        <span className="sr-only">搜尋姓名或職稱</span>
                        <input
                          type="search"
                          placeholder="搜尋姓名或職稱"
                          value={query}
                          maxLength={100}
                          onChange={(event) => setQuery(event.target.value)}
                        />
                      </label>
                      <label htmlFor="member-visibility">
                        <span className="sr-only">公開狀態</span>
                        <UiSelect
                          id="member-visibility"
                          aria-label="公開狀態"
                          value={visibility}
                          onValueChange={(next) => {
                            if (next !== "all" && next !== "listed" && next !== "hidden") return;
                            setVisibility(next);
                            void loadFirst({ query, visibility: next });
                          }}
                          options={[
                            { value: "all", label: "全部狀態" },
                            { value: "listed", label: "公開" },
                            { value: "hidden", label: "不顯示" },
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
                        {applied.query || applied.visibility !== "all"
                          ? "沒有符合條件的成員。"
                          : "尚無成員資料。"}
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
                                {entry.isListed ? "公開名錄" : "不顯示"} · 版本 {entry.version}
                              </span>
                              <strong>{entry.displayName}</strong>
                              <small>{entry.title || "未填職稱"}</small>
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
                  <section className="content-admin__editor-pane" aria-label="成員編輯">
                    <div className="content-admin__editor-head">
                      <button
                        type="button"
                        disabled={busy || accountBusy}
                        onClick={async () => {
                          if (await confirmLeave()) {
                            setMode("list");
                            setItem(null);
                            setSourceOpen(false);
                          }
                        }}
                      >
                        ← 返回成員列表
                      </button>
                      <strong>{mode === "create" ? "新增成員" : "編輯成員"}</strong>
                      <small>
                        {mode === "create"
                          ? "新成員"
                          : item?.accountLinked
                            ? "已連結單一入口帳號"
                            : "尚未連結帳號"}
                      </small>
                    </div>
                    {item && (
                      <div className="content-admin__metadata">
                        <span className={item.isListed ? "is-published" : ""}>
                          {item.isListed ? "公開名錄" : "不顯示"}
                        </span>
                        <span>版本 {item.version}</span>
                      </div>
                    )}
                    <form
                      className={`content-admin__form member-admin__form ${styles.layout}`}
                      onSubmit={(event) => void save(event)}
                    >
                      <div className={styles.content}>
                        <label>
                          姓名
                          <input
                            value={displayName}
                            onChange={(event) => setDisplayName(event.target.value)}
                            required
                            maxLength={180}
                            disabled={busy}
                          />
                        </label>
                        <label>
                          職稱（選填）
                          <input
                            value={title}
                            onChange={(event) => setTitle(event.target.value)}
                            maxLength={160}
                            disabled={busy}
                          />
                        </label>
                        <section aria-label="成員介紹">
                          <h2>個人介紹</h2>
                          <ContentEditor
                            key={item ? `${item.id}:${item.version}` : "new"}
                            value={draft.bioHtml}
                            onChange={(bioHtml) =>
                              setDraft((previous) => ({ ...previous, bioHtml }))
                            }
                            disabled={busy || accountBusy}
                            onSourceModeChange={setSourceOpen}
                          />
                        </section>
                        <label className="member-admin__visibility">
                          <input
                            type="checkbox"
                            checked={isListed}
                            onChange={(event) => setIsListed(event.target.checked)}
                            disabled={busy}
                          />
                          <span>顯示在公開成員名錄</span>
                        </label>
                        <p className="content-admin__hint">
                          隱藏名錄不會刪除既有論文的作者署名。成員可先建立，之後再綁定帳號。
                        </p>
                        {dirty && <p className="content-admin__hint">有尚未儲存的變更。</p>}
                        {sourceOpen && <output>請先套用或取消 HTML 編輯，再儲存。</output>}
                        {item && <MemberWorks item={item} />}
                      </div>
                      <aside className={styles.sidebar}>
                        <div className="content-admin__actions">
                          <button
                            type="submit"
                            className="content-admin__primary"
                            disabled={busy || accountBusy || sourceOpen || Boolean(item && !dirty)}
                          >
                            儲存
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setShowPreview((value) => !value)}
                          >
                            {showPreview ? "收起預覽" : "預覽"}
                          </button>
                        </div>
                        {showPreview && (
                          <ProfilePreview displayName={displayName} title={title} draft={draft} />
                        )}
                        <ProfileContactFields
                          draft={draft}
                          onChange={setDraft}
                          disabled={busy || accountBusy}
                        />
                      </aside>
                    </form>
                    {item && (
                      <section className="member-admin__accounts" aria-label="帳號綁定">
                        <h2>帳號綁定</h2>
                        <p>{item.accountLinked ? "已綁定單一入口帳號" : "尚未綁定帳號"}</p>
                        {dirty && <p>請先儲存成員資料，再變更帳號綁定。</p>}
                        {item.accountLinked ? (
                          <button
                            type="button"
                            disabled={busy || accountBusy || dirty}
                            onClick={() => void bindAccount(null)}
                          >
                            解除綁定
                          </button>
                        ) : (
                          <>
                            <form
                              onSubmit={(event) => void searchAccounts(event)}
                              className="member-admin__account-search"
                            >
                              <label>
                                搜尋單一入口帳號
                                <input
                                  type="search"
                                  value={accountQuery}
                                  maxLength={100}
                                  minLength={2}
                                  required
                                  disabled={busy || accountBusy}
                                  onChange={(event) => {
                                    setAccountQuery(event.target.value);
                                    setAccounts(null);
                                    setSelectedAccount("");
                                  }}
                                />
                              </label>
                              <button
                                type="submit"
                                disabled={busy || accountBusy || accountQuery.trim().length < 2}
                              >
                                搜尋帳號
                              </button>
                            </form>
                            {accountBusy && <output>搜尋中…</output>}
                            {accounts?.state === "ready" ? (
                              accounts.items.length ? (
                                <fieldset disabled={busy || accountBusy}>
                                  <legend>選擇要綁定的帳號</legend>
                                  {accounts.items.map((account) => (
                                    <label
                                      key={account.subject}
                                      className="member-admin__account-option"
                                    >
                                      <input
                                        type="radio"
                                        name="member-account"
                                        value={account.subject}
                                        checked={selectedAccount === account.subject}
                                        onChange={() => setSelectedAccount(account.subject)}
                                      />
                                      <span>
                                        {account.displayName || account.username}
                                        <small>
                                          {account.username} · {account.email}
                                        </small>
                                      </span>
                                    </label>
                                  ))}
                                </fieldset>
                              ) : (
                                <output>沒有可綁定的帳號。</output>
                              )
                            ) : (
                              accounts && (
                                <p role="alert">
                                  {accounts.state === "FORBIDDEN"
                                    ? messages.FORBIDDEN
                                    : "帳號搜尋暫時無法使用，請稍後再試。"}
                                </p>
                              )
                            )}
                            <button
                              type="button"
                              disabled={busy || accountBusy || dirty || !selectedAccount}
                              onClick={() => void bindAccount(selectedAccount)}
                            >
                              綁定所選帳號
                            </button>
                          </>
                        )}
                      </section>
                    )}
                    {item && (
                      <details className="content-admin__history">
                        <summary>操作紀錄</summary>
                        <ol>
                          {item.history.map((event, index) => (
                            <li key={`${event.version}:${index}`}>
                              <strong>
                                {{
                                  create: "建立",
                                  update: "更新",
                                  "self-update": "本人更新",
                                  link: "綁定帳號",
                                  unlink: "解除綁定",
                                }[event.action] ?? "更新"}
                              </strong>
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
