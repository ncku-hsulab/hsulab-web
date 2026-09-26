/**
 * Adapted from Great UI FloatingMenu by Saurabh Sharma (2024–2026).
 * Source: https://www.great-ui.com/r/floating-menu.json
 * License: https://github.com/Saurabh-2607/GreatUI/blob/main/LICENSE
 * Great UI Custom License: application use allowed; no standalone UI-kit redistribution.
 * Retains the capsule, grouped links and Motion spring/stagger; Radix Dialog owns modal accessibility.
 */
import { useEffect, useState } from "react";
import { Dialog } from "radix-ui";
import { motion, useReducedMotion } from "motion/react";
import { getPublicAuthStatus } from "./public-auth.functions";
import { getPublicPageLinks } from "./page-navigation.functions";
import "./public-menu.css";

export const publicSections = [
  { href: "/", label: "首頁", current: "home" },
  { href: "/research", label: "研究方向", current: "research" },
  { href: "/publications", label: "出版品與成果", current: "publications" },
  { href: "/news", label: "最新消息", current: "news" },
  { href: "/blogs", label: "部落格", current: "blogs" },
  { href: "/members", label: "成員", current: "members" },
] as const;

export function PublicMenu({ current }: { current?: (typeof publicSections)[number]["current"] }) {
  const [open, setOpen] = useState(false);
  const reducedMotion = useReducedMotion();
  const [signedIn, setSignedIn] = useState(false);
  const [pages, setPages] = useState<Awaited<ReturnType<typeof getPublicPageLinks>>>([]);
  useEffect(() => {
    let active = true;
    const header = current === "home" ? document.getElementById("site-header") : null;
    header?.setAttribute("data-public-menu-ready", "true");
    void getPublicAuthStatus()
      .then((status) => {
        if (active) setSignedIn(status.signedIn);
      })
      .catch(() => undefined);
    void getPublicPageLinks()
      .then((items) => {
        if (active) setPages(items);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      header?.removeAttribute("data-public-menu-ready");
    };
  }, [current]);

  const itemVariants = {
    closed: { opacity: 0, y: 12 },
    open: {
      opacity: 1,
      y: 0,
      transition: { type: "spring" as const, stiffness: 300, damping: 24 },
    },
  };
  return (
    <div className={`public-menu${current === "home" ? " public-menu--home" : ""}`}>
      <a
        className="public-menu__account"
        href={signedIn ? "/workspace" : "/auth/login?returnTo=%2Fworkspace"}
      >
        <span className="public-menu__account-dot" aria-hidden="true" />
        {signedIn ? "網站管理" : "登入"}
        <span aria-hidden="true">↗</span>
      </a>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Trigger className="public-menu__trigger">
          <span>探索 HsuLab</span>
          <span className="public-menu__toggle">
            選單 <i aria-hidden="true">☰</i>
          </span>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="public-menu__backdrop" />
          <Dialog.Content className="public-menu__dialog" aria-describedby={undefined}>
            <div>
              <div className="public-menu__top">
                <Dialog.Title asChild>
                  <span>探索 HsuLab</span>
                </Dialog.Title>
                <Dialog.Close aria-label="關閉選單">
                  關閉 <span aria-hidden="true">×</span>
                </Dialog.Close>
              </div>
              <motion.nav
                className="public-menu__links"
                aria-label="公開網站導覽"
                initial={reducedMotion ? false : "closed"}
                animate="open"
                variants={{ open: { transition: { staggerChildren: 0.02, delayChildren: 0.05 } } }}
              >
                {publicSections.map(({ href, label, current: page }, index) => (
                  <motion.a
                    key={href}
                    href={href}
                    aria-current={current === page ? "page" : undefined}
                    variants={reducedMotion ? undefined : itemVariants}
                    onClick={() => setOpen(false)}
                  >
                    <small aria-hidden="true">{String(index + 1).padStart(2, "0")}</small>
                    <span>{label}</span>
                    <b aria-hidden="true">↗</b>
                  </motion.a>
                ))}
              </motion.nav>
              <div className="public-menu__secondary">
                {pages.map((page) => (
                  <a
                    key={page.slug}
                    href={`/pages/${encodeURIComponent(page.slug)}`}
                    onClick={() => setOpen(false)}
                  >
                    {page.navigationLabel || page.title}
                    <span aria-hidden="true">↗</span>
                  </a>
                ))}
                <a href="/search" onClick={() => setOpen(false)}>
                  搜尋網站 <span aria-hidden="true">↗</span>
                </a>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <noscript>
        <nav className="public-menu__fallback" aria-label="公開網站導覽">
          {publicSections.map(({ href, label }) => (
            <a key={href} href={href}>
              {label}
            </a>
          ))}
          <a href="/search">搜尋</a>
        </nav>
      </noscript>
    </div>
  );
}
