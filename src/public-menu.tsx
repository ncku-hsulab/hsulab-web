/**
 * Adapted from Great UI FloatingMenu by Saurabh Sharma (2024–2026).
 * Source: https://www.great-ui.com/r/floating-menu.json
 * License: https://github.com/Saurabh-2607/GreatUI/blob/main/LICENSE
 * Great UI Custom License: application use allowed; no standalone UI-kit redistribution.
 * Retains the capsule, grouped links and Motion spring/stagger; Ariakit owns modal accessibility.
 */
import { useEffect, useId, useState } from "react";
import { Dialog, DialogDisclosure, DialogDismiss, useDialogStore } from "@ariakit/react";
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
  const id = useId();
  const dialog = useDialogStore();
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
      <DialogDisclosure store={dialog} className="public-menu__trigger">
        <span>探索 HsuLab</span>
        <span className="public-menu__toggle">
          選單 <i aria-hidden="true">☰</i>
        </span>
      </DialogDisclosure>
      <Dialog
        store={dialog}
        unmountOnHide
        className="public-menu__dialog"
        aria-labelledby={`${id}-title`}
        backdrop={<div className="public-menu__backdrop" />}
      >
        <div>
          <div className="public-menu__top">
            <span id={`${id}-title`}>探索 HsuLab</span>
            <DialogDismiss store={dialog} aria-label="關閉選單">
              關閉 <span aria-hidden="true">×</span>
            </DialogDismiss>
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
                onClick={() => dialog.hide()}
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
                onClick={() => dialog.hide()}
              >
                {page.navigationLabel || page.title}
                <span aria-hidden="true">↗</span>
              </a>
            ))}
            <a href="/search" onClick={() => dialog.hide()}>
              搜尋網站 <span aria-hidden="true">↗</span>
            </a>
          </div>
        </div>
      </Dialog>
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
