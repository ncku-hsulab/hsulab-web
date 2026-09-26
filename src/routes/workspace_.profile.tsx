import { createFileRoute, Link, redirect, useBlocker } from "@tanstack/react-router";
import { useConfirm } from "../ui-confirm";
import { useEffect, useState, type FormEvent } from "react";
import { changeOwnProfile, getOwnProfile } from "../member-admin.functions";
import { getPublicAuthStatus } from "../public-auth.functions";
import { WorkspaceHeader } from "../workspace-header";
import contentCss from "../content-admin.css?url";
import memberCss from "../member-admin.css?url";
import { ContentEditor } from "../content-editor";
import styles from "../member-profile.module.css";
import DOMPurify from "dompurify";
import { requireWorkspaceAccess } from "../workspace-access";
import workspaceCss from "../workspace.css?url";

export const contactKeys = [
  "publicEmail",
  "secondaryEmail",
  "websiteUrl",
  "researchInterests",
  "office",
] as const;
export type ProfileDraft = { bioHtml: string } & Record<(typeof contactKeys)[number], string>;
export function profileDraft(
  item?: { bio: string | null; bioHtml: string | null } & Record<
    (typeof contactKeys)[number],
    string | null
  >,
): ProfileDraft {
  const escape = (text: string) =>
    text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
  return {
    bioHtml: item?.bioHtml ?? (item?.bio ? `<p>${escape(item.bio)}</p>` : ""),
    publicEmail: item?.publicEmail ?? "",
    secondaryEmail: item?.secondaryEmail ?? "",
    websiteUrl: item?.websiteUrl ?? "",
    researchInterests: item?.researchInterests ?? "",
    office: item?.office ?? "",
  };
}
export function profilePayload(draft: ProfileDraft, original: ProfileDraft) {
  return {
    ...(draft.bioHtml !== original.bioHtml ? { bioHtml: draft.bioHtml || null } : {}),
    publicEmail: draft.publicEmail.trim() || null,
    secondaryEmail: draft.secondaryEmail.trim() || null,
    websiteUrl: draft.websiteUrl.trim() || null,
    researchInterests: draft.researchInterests.trim() || null,
    office: draft.office.trim() || null,
  };
}
export function ProfileContactFields({
  draft,
  onChange,
  disabled,
}: {
  draft: ProfileDraft;
  onChange: (draft: ProfileDraft) => void;
  disabled: boolean;
}) {
  const names = {
    publicEmail: "公開 Email",
    secondaryEmail: "其他聯絡 Email",
    websiteUrl: "個人網站",
    researchInterests: "研究興趣",
    office: "辦公室",
  };
  return (
    <section className={styles.contacts}>
      <h2>聯絡與研究資訊</h2>
      <p className="content-admin__hint">這些欄位用於公開個人頁，請只填寫願意公開的資訊。</p>
      {contactKeys.map((key) => (
        <label key={key}>
          {names[key]}
          <input
            type={key.endsWith("Email") ? "email" : key === "websiteUrl" ? "url" : "text"}
            maxLength={
              key.endsWith("Email")
                ? 254
                : key === "websiteUrl"
                  ? 2048
                  : key === "office"
                    ? 200
                    : 2000
            }
            value={draft[key]}
            disabled={disabled}
            onChange={(event) => onChange({ ...draft, [key]: event.target.value })}
            placeholder={key === "websiteUrl" ? "https://" : undefined}
          />
        </label>
      ))}
    </section>
  );
}
export function MemberWorks({ item }: { item: Pick<Item, "publications" | "posts"> }) {
  return (
    <section className={styles.works}>
      <h2>公開成果與文章</h2>
      <p className="content-admin__hint">依成果作者關聯及文章建立紀錄自動彙整。</p>
      <h3>研究成果</h3>
      {item.publications.length ? (
        <ul>
          {item.publications.map((work) => (
            <li key={work.id}>
              <Link to="/publications" hash={`publication-${work.id}`}>
                {work.title}
              </Link>
              <small>
                {work.year} · {work.venue}
              </small>
            </li>
          ))}
        </ul>
      ) : (
        <p>尚無已公開的關聯成果。</p>
      )}
      <h3>文章</h3>
      {item.posts.length ? (
        <ul>
          {item.posts.map((post) => (
            <li key={post.id}>
              <Link to="/blogs/$slug" params={{ slug: post.slug }}>
                {post.title}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p>尚無已公開的文章。</p>
      )}
    </section>
  );
}

export function ProfilePreview({
  displayName,
  title,
  draft,
}: {
  displayName: string;
  title: string;
  draft: ProfileDraft;
}) {
  const [html, setHtml] = useState("");
  useEffect(() => {
    // Browser DOMPurify is initialized only after hydration; SSR emits no draft HTML.
    // eslint-disable-next-line react/set-state-in-effect
    setHtml(
      DOMPurify.sanitize(draft.bioHtml, {
        ALLOWED_TAGS: [
          "p",
          "br",
          "h2",
          "h3",
          "h4",
          "strong",
          "em",
          "u",
          "s",
          "blockquote",
          "ul",
          "ol",
          "li",
          "pre",
          "code",
          "hr",
          "div",
          "span",
          "table",
          "thead",
          "tbody",
          "tr",
          "th",
          "td",
          "del",
          "a",
        ],
        ALLOWED_ATTR: [],
      }),
    );
  }, [draft.bioHtml]);
  return (
    <section className={styles.preview}>
      <small>個人頁預覽</small>
      <h2>{displayName || "未填姓名"}</h2>
      <p>{title}</p>
      <p>{draft.researchInterests}</p>
      <div className={styles.richPreview} dangerouslySetInnerHTML={{ __html: html }} />
      {[draft.publicEmail, draft.secondaryEmail, draft.websiteUrl, draft.office]
        .filter(Boolean)
        .map((value, index) => (
          <p key={index}>{value}</p>
        ))}
    </section>
  );
}

type Item = Extract<Awaited<ReturnType<typeof getOwnProfile>>, { state: "ready" }>["item"];

const messages: Record<string, string> = {
  FORBIDDEN: "登入或成員關聯已失效。請先保存未儲存資料，再重新登入。",
  INVALID: "請檢查姓名、聯絡資訊、網址與簡介長度。",
  CONFLICT: "個人資料已在另一個視窗更新，請重新整理後再編輯。",
  UNAVAILABLE: "暫時無法儲存，請稍後再試。",
};

export const Route = createFileRoute("/workspace_/profile")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/profile", "member"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({
    meta: [{ title: "個人資料 — HsuLab" }, { name: "robots", content: "noindex" }],
    links: [
      { rel: "stylesheet", href: contentCss },
      { rel: "stylesheet", href: memberCss },
      { rel: "stylesheet", href: workspaceCss },
    ],
  }),
  loader: async () => {
    const profile = await getOwnProfile();
    const signedIn = profile.state === "ready" || (await getPublicAuthStatus()).signedIn;
    if (profile.state === "FORBIDDEN" && !signedIn)
      throw redirect({
        href: "/auth/login?returnTo=%2Fworkspace%2Fprofile",
        reloadDocument: true,
        headers: { "Cache-Control": "private, no-store" },
      });
    return { profile, signedIn };
  },
  component: Profile,
});

function Profile() {
  const confirm = useConfirm();
  const { profile, signedIn } = Route.useLoaderData();
  const [item, setItem] = useState<Item | null>(profile.state === "ready" ? profile.item : null);
  const [displayName, setDisplayName] = useState(item?.displayName ?? "");
  const [title, setTitle] = useState(item?.title ?? "");
  const [draft, setDraft] = useState(() => profileDraft(item ?? undefined));
  const [sourceOpen, setSourceOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const dirty =
    item !== null &&
    (sourceOpen ||
      displayName !== item.displayName ||
      title !== (item.title ?? "") ||
      JSON.stringify(draft) !== JSON.stringify(profileDraft(item)));

  useBlocker({
    shouldBlockFn: async () => dirty && !(await confirm("尚有未儲存的資料，確定離開？")),
    enableBeforeUnload: dirty,
  });

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!item) return;
    setBusy(true);
    setMessage("");
    let committed = false;
    try {
      const result = await changeOwnProfile({
        data: {
          version: item.version,
          displayName,
          title: title.trim() || null,
          bio: item.bio,
          ...profilePayload(draft, profileDraft(item)),
        },
      });
      if (!result.ok) return setMessage(messages[result.error]);
      committed = true;
      const refreshed = await getOwnProfile();
      if (refreshed.state !== "ready") throw new Error("Profile refresh unavailable");
      setItem(refreshed.item);
      setDisplayName(refreshed.item.displayName);
      setTitle(refreshed.item.title ?? "");
      setDraft(profileDraft(refreshed.item));
      setMessage("個人資料已儲存。");
    } catch {
      setMessage(
        committed
          ? "已儲存，但無法重新讀取；請重新整理。"
          : "無法確認儲存結果；請先重新整理再重試。",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="content-admin member-admin workspace-editor-shell" data-editor="true">
      <a className="content-admin__skip" href="#main-content">
        跳到主要內容
      </a>
      <WorkspaceHeader
        current="profile"
        canManageContent={profile.state === "ready" && profile.canManageContent}
        signedIn={signedIn}
        displayName={item?.displayName}
      />
      <div className="content-admin__main-wrap">
        <main id="main-content" className="content-admin__main" tabIndex={-1}>
          <h1 className="sr-only">個人資料</h1>
          {profile.state === "FORBIDDEN" ? (
            <div className="content-admin__access">
              <p>目前帳號尚未關聯實驗室成員資料，請洽管理員。</p>
            </div>
          ) : profile.state !== "ready" || !item ? (
            <div className="content-admin__access">
              <p>個人資料暫時無法讀取。</p>
              <button type="button" onClick={() => window.location.reload()}>
                重試
              </button>
            </div>
          ) : (
            <div className={`content-admin__columns is-editor ${styles.fullWidth}`}>
              <section className="content-admin__editor-pane" aria-label="個人資料編輯">
                <div className="content-admin__editor-head">
                  <strong>個人資料</strong>
                  <small>{item.isListed ? "公開成員名錄" : "未顯示於公開名錄"}</small>
                </div>
                {message && (
                  <output className="content-admin__message" aria-live="polite">
                    {message}
                  </output>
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
                    <section aria-label="個人介紹">
                      <h2>個人介紹</h2>
                      <ContentEditor
                        key={`${item.id}:${item.version}`}
                        value={draft.bioHtml}
                        onChange={(bioHtml) => setDraft((previous) => ({ ...previous, bioHtml }))}
                        disabled={busy}
                        onSourceModeChange={setSourceOpen}
                      />
                    </section>
                    <p className="content-admin__hint">
                      公開名錄是否顯示由網站管理員設定；這裡的資料不會變更單一入口帳號。
                    </p>
                    {dirty && <p className="content-admin__hint">有尚未儲存的變更。</p>}
                    {sourceOpen && <output>請先套用或取消 HTML 編輯，再儲存。</output>}
                    <ProfileContactFields draft={draft} onChange={setDraft} disabled={busy} />
                    <MemberWorks item={item} />
                  </div>
                  <aside className={styles.sidebar}>
                    <div className="content-admin__actions">
                      <button
                        type="submit"
                        className="content-admin__primary"
                        disabled={busy || !dirty || sourceOpen}
                      >
                        儲存變更
                      </button>
                    </div>
                    <ProfilePreview displayName={displayName} title={title} draft={draft} />
                    {item.isListed && (
                      <Link
                        to="/members/$id"
                        params={{ id: item.id }}
                        target="_blank"
                        rel="noreferrer"
                      >
                        查看已儲存的公開頁 ↗
                      </Link>
                    )}
                  </aside>
                </form>
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
