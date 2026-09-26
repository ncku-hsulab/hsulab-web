import { createFileRoute, redirect } from "@tanstack/react-router";
import { getWorkspaceSummary } from "../workspace-summary.functions";
import { getPublicAuthStatus } from "../public-auth.functions";
import { WorkspaceHeader } from "../workspace-header";
import contentCss from "../content-admin.css?url";
import styles from "../workspace-shell.module.css";
import * as Ariakit from "@ariakit/react";
import { motion, useReducedMotion } from "motion/react";
import { requireWorkspaceAccess } from "../workspace-access";

export const Route = createFileRoute("/workspace")({
  beforeLoad: () => requireWorkspaceAccess("/workspace"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({
    meta: [{ title: "網站管理 — HsuLab" }, { name: "robots", content: "noindex" }],
    links: [{ rel: "stylesheet", href: contentCss }],
  }),
  loader: async () => {
    const result = await getWorkspaceSummary();
    if (result.configured && !result.identity && !(await getPublicAuthStatus()).signedIn)
      throw redirect({ href: "/auth/login?returnTo=%2Fworkspace", reloadDocument: true });
    return result;
  },
  component: Workspace,
});
function Entry({
  href,
  title,
  detail,
  symbol,
}: {
  href: string;
  title: string;
  detail: string;
  symbol?: string;
}) {
  return (
    <a className={styles.entry} href={href}>
      <div>
        {symbol && (
          <span className={styles.entrySymbol} aria-hidden="true">
            {symbol}
          </span>
        )}
        <strong>{title}</strong>
        <small>{detail}</small>
      </div>
      <b aria-hidden="true">↗</b>
    </a>
  );
}
function Workspace() {
  const reduced = useReducedMotion();
  const { identity, summary } = Route.useLoaderData();
  return (
    <div className="content-admin">
      <WorkspaceHeader
        current="home"
        signedIn={identity?.state === "authenticated"}
        canManageContent={Boolean(summary?.canManage)}
        displayName={identity?.state === "authenticated" ? identity.member?.displayName : undefined}
      />
      <main className={styles.home}>
        <div className={styles.title}>
          <h1>網站管理</h1>
          <time>
            {new Date().toLocaleDateString("zh-TW", {
              timeZone: "Asia/Taipei",
              year: "numeric",
              month: "long",
              day: "numeric",
              weekday: "long",
            })}
          </time>
        </div>
        {!summary ? (
          <p className={styles.empty}>
            {identity?.state === "authenticated"
              ? "帳號尚未關聯成員檔案，請聯絡管理員。"
              : "暫時無法驗證登入，請重新登入。"}{" "}
            <a href="/auth/login?returnTo=%2Fworkspace">登入</a>
          </p>
        ) : (
          <Ariakit.TabProvider defaultSelectedId="personal-work">
            <Ariakit.TabList className={styles.tabs} aria-label="工作分類">
              <Ariakit.Tab id="personal-work">我的工作</Ariakit.Tab>
              {summary.canManage && (
                <Ariakit.Tab id="publishing-work">
                  內容出版 <span>{summary.drafts}</span>
                </Ariakit.Tab>
              )}
            </Ariakit.TabList>
            <div className={styles.layout}>
              <div>
                <Ariakit.TabPanel tabId="personal-work">
                  <motion.div
                    initial={{ opacity: 0, y: reduced ? 0 : 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22 }}
                  >
                    <section className={styles.section}>
                      <div className={styles.personal}>
                        <Entry
                          href="/workspace/calendar"
                          symbol="◷"
                          title="行事曆與預約"
                          detail={
                            summary.pending
                              ? `${summary.pending} 筆預約等待回覆`
                              : "安排時間、預約成員"
                          }
                        />
                        <Entry
                          href="/workspace/profile"
                          symbol="◎"
                          title="我的公開頁"
                          detail="個人介紹、聯絡方式與研究成果"
                        />
                      </div>
                    </section>
                    {summary.pages.length > 0 && (
                      <section className={styles.section}>
                        <h2>內部資料</h2>
                        {summary.pages.map((page) => (
                          <Entry
                            key={page.slug}
                            href={`/pages/${page.slug}`}
                            title={page.navigationLabel || page.title}
                            detail="內部頁面"
                          />
                        ))}
                      </section>
                    )}
                  </motion.div>
                </Ariakit.TabPanel>
                {summary.canManage && (
                  <Ariakit.TabPanel tabId="publishing-work">
                    <section className={`${styles.section} ${styles.publishing}`}>
                      <Entry
                        href="/workspace/content?kind=blog"
                        title="部落格"
                        detail="撰寫文章與研究紀錄"
                      />
                      <Entry
                        href="/workspace/content?kind=news"
                        title="最新消息"
                        detail="實驗室公告與近期動態"
                      />
                      <Entry
                        href="/workspace/content?kind=page"
                        title="自訂頁面"
                        detail="維護規則、介紹與常設內容"
                      />
                      <Entry
                        href="/workspace/publications"
                        title="研究與成果"
                        detail="論文、研究進度與專案"
                      />
                    </section>
                  </Ariakit.TabPanel>
                )}
              </div>
              <aside className={styles.activity}>
                <h2>接下來的安排</h2>
                {summary.events.length ? (
                  <ul>
                    {summary.events.map((e) => (
                      <li key={e.id}>
                        <a href="/workspace/calendar">
                          <small>
                            {new Date(e.startsAt).toLocaleString("zh-TW", {
                              timeZone: "Asia/Taipei",
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </small>
                          {e.title || "已確認預約"}
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={styles.empty}>目前沒有已確認的行程。</p>
                )}
                {summary.canManage && (
                  <>
                    <h2>出版工作</h2>
                    <p className={styles.empty}>{summary.drafts} 篇草稿待完成</p>
                    <a href="/workspace/content?kind=blog">前往編輯台 →</a>
                  </>
                )}
              </aside>
            </div>
          </Ariakit.TabProvider>
        )}
      </main>
    </div>
  );
}
