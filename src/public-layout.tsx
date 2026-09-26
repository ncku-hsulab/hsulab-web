import { type ReactNode } from "react";
import { PublicMenu, publicSections } from "./public-menu";

export function PublicLayout({
  children,
  current,
}: Readonly<{ children: ReactNode; current?: (typeof publicSections)[number]["current"] }>) {
  return (
    <div className="inner-page">
      <a className="skip-link" href="#main-content">
        跳到主要內容
      </a>
      <header className="inner-header">
        <a className="inner-brand" href="/" aria-label="HsuLab，回到首頁">
          HSULAB<span>.</span>
        </a>
        <PublicMenu current={current} />
      </header>
      <main id="main-content" tabIndex={-1}>
        {children}
      </main>
      <footer className="inner-footer">
        <a href="/">
          HSULAB<span>.</span>
        </a>
        <nav aria-label="頁尾導覽">
          {publicSections
            .filter(({ current }) => current !== "home")
            .map(({ href, label }) => (
              <a key={href} href={href}>
                {label}
              </a>
            ))}
        </nav>
      </footer>
    </div>
  );
}
