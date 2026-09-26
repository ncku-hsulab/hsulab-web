import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { currentIdentity, isIdentityConfigured } from "../identity.server";
import { getPublicAuthStatus } from "../public-auth.functions";
import { WorkspaceHeader } from "../workspace-header";
import { WorkspaceCalendar } from "../workspace-calendar";
import contentCss from "../content-admin.css?url";
import workspaceCss from "../workspace.css?url";
import { requireWorkspaceAccess } from "../workspace-access";

const getIdentity = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  return { identity: await currentIdentity(), configured: isIdentityConfigured() };
});

export const Route = createFileRoute("/workspace_/calendar")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/calendar", "member"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({
    meta: [{ title: "行事曆與預約 — HsuLab" }, { name: "robots", content: "noindex" }],
    links: [
      { rel: "stylesheet", href: contentCss },
      { rel: "stylesheet", href: workspaceCss },
    ],
  }),
  loader: async () => {
    const result = await getIdentity();
    if (result.configured && !result.identity && !(await getPublicAuthStatus()).signedIn)
      throw redirect({
        href: "/auth/login?returnTo=%2Fworkspace%2Fcalendar",
        reloadDocument: true,
        headers: { "Cache-Control": "private, no-store" },
      });
    return result;
  },
  component: Workspace,
});

function Workspace() {
  const { identity, configured } = Route.useLoaderData();
  return (
    <div className="content-admin workspace-page workspace-calendar-page">
      <a className="content-admin__skip" href="#main-content">
        跳到主要內容
      </a>
      <WorkspaceHeader
        current="calendar"
        canManageContent={Boolean(
          identity?.state === "authenticated" &&
          identity.member &&
          identity.roles.includes("admin"),
        )}
        signedIn={identity?.state === "authenticated"}
        displayName={identity?.state === "authenticated" ? identity.member?.displayName : undefined}
      />
      <div className="content-admin__main-wrap">
        <main id="main-content" className="content-admin__main" tabIndex={-1}>
          <h1 className="sr-only">行事曆與預約</h1>
          {!configured ? (
            <p className="workspace-state">此環境尚未設定中央單一登入。公開網站仍可正常瀏覽。</p>
          ) : identity?.state === "unavailable" ? (
            <p className="workspace-state">
              成員工作區暫時無法驗證身份或讀取資料，請稍後再試；公開網站不受影響。
            </p>
          ) : !identity ? (
            <div className="workspace-state">
              <p>請先登入以查看自己的行事曆與預約。</p>
              <a href="/auth/login?returnTo=%2Fworkspace%2Fcalendar">前往登入 ↗</a>
            </div>
          ) : !identity.member ? (
            <div className="workspace-state">
              <p>
                登入成功，但這個中央帳號尚未與網站成員檔案關聯。請由網站管理員完成關聯；不會依 email
                自動認領。
              </p>
              <p>請聯絡網站管理員完成成員關聯。</p>
            </div>
          ) : (
            <WorkspaceCalendar />
          )}
        </main>
      </div>
    </div>
  );
}
