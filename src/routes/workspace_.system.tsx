import { createFileRoute, redirect } from "@tanstack/react-router";
import { getWorkspaceSummary } from "../workspace-summary.functions";
import { WorkspaceHeader } from "../workspace-header";
import contentCss from "../content-admin.css?url";
import styles from "../workspace-shell.module.css";
import { getPageViews } from "../page-views.functions";
import { requireWorkspaceAccess } from "../workspace-access";
export const Route = createFileRoute("/workspace_/system")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/system", "admin"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({
    meta: [{ title: "系統管理 — HsuLab" }, { name: "robots", content: "noindex" }],
    links: [{ rel: "stylesheet", href: contentCss }],
  }),
  loader: async () => {
    const result = await getWorkspaceSummary();
    if (!result.identity)
      throw redirect({ href: "/auth/login?returnTo=%2Fworkspace%2Fsystem", reloadDocument: true });
    return { ...result, views: result.summary?.canManage ? await getPageViews() : [] };
  },
  component: System,
});
const actions: Record<string, string> = {
  create: "建立",
  update: "更新",
  publish: "發布",
  unpublish: "下架",
  "self-update": "更新個人資料",
  link: "綁定帳號",
  unlink: "解除綁定",
};
const kinds: Record<string, string> = {
  member: "成員",
  blog: "部落格",
  news: "最新消息",
  page: "頁面",
  publication: "成果",
};
function System() {
  const { identity, summary, views } = Route.useLoaderData();
  return (
    <div className="content-admin">
      <WorkspaceHeader
        current="system"
        signedIn={identity?.state === "authenticated"}
        canManageContent={Boolean(summary?.canManage)}
      />
      <main className={styles.home}>
        {!summary?.canManage ? (
          <p>需要網站管理權限。</p>
        ) : (
          <>
            <div className={styles.title}>
              <h1>系統總覽</h1>
              <a href="/workspace/members">管理成員 →</a>
            </div>
            <div className={styles.stats}>
              <div>
                <strong>{summary.members}</strong>
                <span>成員檔案</span>
              </div>
              <div>
                <strong>{summary.drafts}</strong>
                <span>內容草稿</span>
              </div>
            </div>
            <section className={styles.section}>
              <h2>近 30 天瀏覽紀錄</h2>
              <p className={styles.empty}>
                依頁面類別彙整瀏覽次數；不記錄訪客身分，不代表不重複訪客人數。
              </p>
              {views.length ? (
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>頁面類別</th>
                      <th>瀏覽次數</th>
                    </tr>
                  </thead>
                  <tbody>
                    {views.map((view) => (
                      <tr key={view.section}>
                        <td>{view.section}</td>
                        <td>{view._sum.views ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p>尚無瀏覽紀錄。</p>
              )}
            </section>
            <section className={styles.section}>
              <h2>近期操作</h2>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>時間</th>
                    <th>範圍</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.history.map((e) => (
                    <tr key={e.id}>
                      <td>
                        {new Date(e.createdAt).toLocaleString("zh-TW", { timeZone: "Asia/Taipei" })}
                      </td>
                      <td>{kinds[e.kind] ?? e.kind}</td>
                      <td>{actions[e.action] ?? e.action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!summary.history.length && <p>尚無操作紀錄。</p>}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
