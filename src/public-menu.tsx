/**
 * Adapted from Great UI FloatingMenu by Saurabh Sharma (2024–2026).
 * Source: https://www.great-ui.com/r/floating-menu.json
 * License: https://github.com/Saurabh-2607/GreatUI/blob/main/LICENSE
 * Great UI Custom License: application use allowed; no standalone UI-kit redistribution.
 * Retains the capsule, grouped links and Motion spring/stagger; the capsule now morphs into
 * the panel (shared layout) and Radix Dialog owns modal accessibility.
 */
import { useEffect, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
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

const morph = { type: "spring" as const, stiffness: 320, damping: 34, mass: 0.9 };
const surface = "public-menu-surface";
const title = "public-menu-title";
const toggle = "public-menu-toggle";
const closedShadow = "0 4px 18px #101a1012";
const openShadow = "0 24px 90px #0b160e33";

export function PublicMenu({ current }: { current?: (typeof publicSections)[number]["current"] }) {
  const [open, setOpen] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [pages, setPages] = useState<Awaited<ReturnType<typeof getPublicPageLinks>>>([]);
  const trigger = useRef<HTMLButtonElement>(null);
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

  const item = {
    closed: { opacity: 0, y: 10 },
    open: {
      opacity: 1,
      y: 0,
      transition: { type: "spring" as const, stiffness: 320, damping: 26 },
    },
  };
  const close = () => setOpen(false);
  const capsule = (
    <>
      <span className="public-menu__label">探索 HsuLab</span>
      <span className="public-menu__toggle">
        選單 <i aria-hidden="true">☰</i>
      </span>
    </>
  );
  // The title and the toggle pill are shared with the panel, so the capsule reads as one
  // surface that grows: nothing cross-fades, the pieces travel to their new places.
  const liveCapsule = (
    <>
      <motion.span layoutId={title} className="public-menu__label">
        <motion.span layout="position">探索 HsuLab</motion.span>
      </motion.span>
      <motion.span layoutId={toggle} className="public-menu__toggle" style={{ borderRadius: 24 }}>
        <motion.span layout="position" className="public-menu__toggle-text">
          選單 <i aria-hidden="true">☰</i>
        </motion.span>
      </motion.span>
    </>
  );

  return (
    <MotionConfig reducedMotion="user" transition={morph}>
      <div className={`public-menu${current === "home" ? " public-menu--home" : ""}`}>
        <span className="public-menu__slot">
          {/* Keeps the header layout stable while the capsule is morphed into the panel. */}
          <span className="public-menu__trigger public-menu__ghost" aria-hidden="true">
            {capsule}
          </span>
          {!open && (
            <motion.button
              ref={trigger}
              type="button"
              layoutId={surface}
              layoutCrossfade={false}
              className="public-menu__trigger"
              style={{ borderRadius: 28, boxShadow: closedShadow }}
              aria-haspopup="dialog"
              aria-expanded={false}
              onClick={() => setOpen(true)}
            >
              <span className="public-menu__capsule">{liveCapsule}</span>
            </motion.button>
          )}
        </span>
        <Dialog.Root open={open} onOpenChange={setOpen}>
          <AnimatePresence>
            {open && (
              <Dialog.Portal forceMount>
                <Dialog.Overlay asChild forceMount>
                  <motion.div
                    className="public-menu__backdrop"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.12 } }}
                    transition={{ duration: 0.2 }}
                  />
                </Dialog.Overlay>
                <Dialog.Content
                  asChild
                  forceMount
                  aria-describedby={undefined}
                  onCloseAutoFocus={(event) => {
                    // The capsule re-mounts after the morph; return focus to it then.
                    event.preventDefault();
                    requestAnimationFrame(() => trigger.current?.focus());
                  }}
                >
                  <motion.div
                    layoutId={surface}
                    layoutCrossfade={false}
                    className="public-menu__dialog"
                    style={{ borderRadius: 32 }}
                    initial={{ boxShadow: closedShadow }}
                    animate={{ boxShadow: openShadow }}
                  >
                    {/* layout keeps the content at its final size while the surface grows. */}
                    <motion.div layout className="public-menu__inner">
                      <div className="public-menu__top">
                        <Dialog.Title asChild>
                          <motion.span layoutId={title}>
                            <motion.span layout="position">探索 HsuLab</motion.span>
                          </motion.span>
                        </Dialog.Title>
                        <Dialog.Close asChild aria-label="關閉選單">
                          <motion.button
                            layoutId={toggle}
                            type="button"
                            style={{ borderRadius: 24 }}
                          >
                            <motion.span
                              layout="position"
                              className="public-menu__toggle-text"
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1, transition: { delay: 0.1, duration: 0.18 } }}
                            >
                              關閉 <span aria-hidden="true">×</span>
                            </motion.span>
                          </motion.button>
                        </Dialog.Close>
                      </div>
                      <motion.div
                        className="public-menu__body"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1, transition: { delay: 0.06, duration: 0.2 } }}
                        exit={{ opacity: 0, transition: { duration: 0.06 } }}
                      >
                        <motion.nav
                          className="public-menu__links"
                          aria-label="公開網站導覽"
                          initial="closed"
                          animate="open"
                          variants={{
                            open: { transition: { staggerChildren: 0.025, delayChildren: 0.1 } },
                          }}
                        >
                          {publicSections.map(({ href, label, current: page }, index) => (
                            <motion.a
                              key={href}
                              href={href}
                              aria-current={current === page ? "page" : undefined}
                              variants={item}
                              onClick={close}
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
                              onClick={close}
                            >
                              {page.navigationLabel || page.title}
                              <span aria-hidden="true">↗</span>
                            </a>
                          ))}
                          <a href="/search" onClick={close}>
                            搜尋網站 <span aria-hidden="true">↗</span>
                          </a>
                        </div>
                        <div className="public-menu__foot">
                          <span>{signedIn ? "已登入 HsuLab" : "實驗室成員"}</span>
                          <a
                            className="public-menu__cta"
                            href={signedIn ? "/workspace" : "/login"}
                            onClick={close}
                          >
                            {signedIn && (
                              <span className="public-menu__cta-dot" aria-hidden="true" />
                            )}
                            {signedIn ? "網站管理" : "登入"}
                            <span aria-hidden="true">↗</span>
                          </a>
                        </div>
                      </motion.div>
                    </motion.div>
                  </motion.div>
                </Dialog.Content>
              </Dialog.Portal>
            )}
          </AnimatePresence>
        </Dialog.Root>
        <noscript>
          <nav className="public-menu__fallback" aria-label="公開網站導覽">
            {publicSections.map(({ href, label }) => (
              <a key={href} href={href}>
                {label}
              </a>
            ))}
            <a href="/search">搜尋</a>
            <a href="/login">登入</a>
          </nav>
        </noscript>
      </div>
    </MotionConfig>
  );
}
