import { portalUrl } from "./portal-link";
import type { ReactNode } from "react";
import * as Ariakit from "@ariakit/react";
import { Link } from "@tanstack/react-router";
import styles from "./workspace-shell.module.css";

type Props = {
  current: "home" | "calendar" | "profile" | "content" | "publications" | "members" | "system";
  canManageContent: boolean;
  signedIn: boolean;
  displayName?: string;
  children?: ReactNode;
};

export function WorkspaceHeader({
  current,
  signedIn,
  displayName,
  children,
  canManageContent,
}: Props) {
  const names = {
    home: "網站管理",
    calendar: "行事曆與預約",
    profile: "我的公開頁",
    content: "內容出版",
    publications: "研究與成果",
    members: "系統管理",
    system: "系統管理",
  };
  return (
    <header className={`workspace-header ${styles.header}`}>
      <div className="workspace-header__main">
        <Link className="workspace-header__brand" to="/workspace" aria-label="HsuLab，回到管理首頁">
          HSULAB<span>.</span>
        </Link>
        <span className="workspace-header__name">{names[current]}</span>
        <div className="workspace-header__links">
          <Link to="/" className={styles.publicLink}>
            查看網站 ↗
          </Link>
          {signedIn && (
            <Ariakit.MenuProvider placement="bottom-end">
              <Ariakit.MenuButton className={styles.account} aria-label="帳號選單">
                <span className={styles.avatar}>
                  {displayName?.slice(0, 1).toUpperCase() || "H"}
                </span>
                <span>{displayName || "我的帳號"}</span>
                <span aria-hidden="true">⌄</span>
              </Ariakit.MenuButton>
              <Ariakit.Menu gutter={10} className={styles.accountMenu} unmountOnHide>
                <div className={styles.accountLabel}>
                  {displayName || "HsuLab"}
                  <small>{canManageContent ? "網站管理員" : "實驗室成員"}</small>
                </div>
                <Ariakit.MenuItem render={<Link to="/workspace/profile" />}>
                  我的公開頁 <span>↗</span>
                </Ariakit.MenuItem>
                {portalUrl && (
                  <Ariakit.MenuItem render={<a href={portalUrl} aria-label="單一入口" />}>
                    單一入口 <span>↗</span>
                  </Ariakit.MenuItem>
                )}
                {canManageContent && (
                  <>
                    <Ariakit.MenuSeparator />
                    <Ariakit.MenuItem render={<Link to="/workspace/system" />}>
                      系統管理 <span>⚙</span>
                    </Ariakit.MenuItem>
                  </>
                )}
                <Ariakit.MenuSeparator />
                <form action="/auth/logout" method="post">
                  <Ariakit.MenuItem render={<button type="submit" aria-label="登出" />}>
                    登出
                  </Ariakit.MenuItem>
                </form>
              </Ariakit.Menu>
            </Ariakit.MenuProvider>
          )}
        </div>
      </div>
      {current !== "home" && (
        <nav className="workspace-header__nav" aria-label={`${names[current]}導覽`}>
          {children ??
            (current === "members" || current === "system" ? (
              <>
                <a
                  href="/workspace/system"
                  aria-current={current === "system" ? "page" : undefined}
                >
                  總覽與紀錄
                </a>
                <a
                  href="/workspace/members"
                  aria-current={current === "members" ? "page" : undefined}
                >
                  成員與帳號關聯
                </a>
              </>
            ) : (
              <span>{names[current]}</span>
            ))}
        </nav>
      )}
    </header>
  );
}
