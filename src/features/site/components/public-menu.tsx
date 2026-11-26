/**
 * Adapted from Great UI FloatingMenu by Saurabh Sharma (2024–2026).
 * Source: https://www.great-ui.com/r/floating-menu.json
 * License: https://github.com/Saurabh-2607/GreatUI/blob/main/LICENSE
 * Great UI Custom License: application use allowed; no standalone UI-kit redistribution.
 * Retains the capsule, grouped links and Motion spring/stagger; the capsule now morphs into
 * the panel (shared layout) and Radix Dialog owns modal accessibility.
 */
import { useEffect, useId, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { getPublicAuthStatus } from "@/features/auth/server/public-auth.functions";
import { getPublicPageLinks } from "@/features/site/server/page-navigation.functions";
import { useI18n } from "@/lib/i18n/use-i18n";
import { LanguageSwitch } from "./language-switch";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useVisualViewport } from "@/hooks/use-visual-viewport";
import { ArrowRight, ArrowUpRight, Search } from "lucide-react";
import { PublicMenuLinks, publicSections, type PublicSection } from "./public-menu-links";
import "@/features/site/styles/public-menu.css";

const morph = { type: "spring" as const, stiffness: 320, damping: 34, mass: 0.9 };

export function PublicMenu({ current }: { current?: PublicSection }) {
  const { t, path } = useI18n();
  const [open, setOpen] = useState(false);
  // Shared elements belong to one page, never to a menu left behind by navigation.
  const instance = `${useId()}-${current ?? "page"}`;
  const surface = `${instance}-surface`;
  const title = `${instance}-title`;
  const toggle = `${instance}-toggle`;
  const viewportStyle = useVisualViewport(open);
  // Radii are half of the rendered heights, so the morph starts from the true shape.
  // Home desktop: 50px capsule, 38px toggle. Inner header and phones: 44px capsule.
  const phone = useMediaQuery("(max-width: 640px)");
  const home = current === "home";
  const capsuleRadius = phone ? 22 : home ? 25 : 22;
  const toggleRadius = phone ? 22 : home ? 19 : 17;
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

  const close = () => setOpen(false);
  const capsule = (
    <>
      <span className="public-menu__label">{t.nav.explore}</span>
      <span className="public-menu__toggle">
        {t.nav.menu} <i aria-hidden="true">☰</i>
      </span>
    </>
  );
  // The title and the toggle pill are shared with the panel, so the capsule reads as one
  // surface that grows: nothing cross-fades, the pieces travel to their new places.
  const liveCapsule = (
    <>
      <motion.span layoutId={title} className="public-menu__label">
        <motion.span layout="position">{t.nav.explore}</motion.span>
      </motion.span>
      <motion.span
        layoutId={toggle}
        className="public-menu__toggle"
        style={{ borderRadius: toggleRadius }}
      >
        <motion.span layout="position" className="public-menu__toggle-text">
          {t.nav.menu} <i aria-hidden="true">☰</i>
        </motion.span>
      </motion.span>
    </>
  );

  return (
    <MotionConfig reducedMotion="user" transition={morph}>
      <motion.div layoutRoot={home} className={`public-menu${home ? " public-menu--home" : ""}`}>
        <LanguageSwitch />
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
              style={{ borderRadius: capsuleRadius }}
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
                    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
                  }}
                >
                  <motion.div
                    layoutRoot
                    className="public-menu__dialog"
                    style={{ ...viewportStyle, borderRadius: 32 }}
                  >
                    {/* Content belongs inside the projected surface, so overflow clips
                        to its current animated bounds rather than the final dialog box.
                        The inner layer only undoes the surface's scale; anchored to the
                        top-right corner the capsule grows from, text stays in place while
                        the surface reveals it instead of sliding with the left edge. */}
                    <motion.div
                      layoutId={surface}
                      layoutCrossfade={false}
                      className="public-menu__surface"
                      style={{ borderRadius: 32 }}
                    >
                      <motion.div
                        layout="position"
                        layoutAnchor={{ x: 1, y: 0 }}
                        className="public-menu__inner"
                      >
                        <div className="public-menu__top">
                          <Dialog.Title asChild>
                            <motion.span
                              // Phones have no capsule title; fade it in with the links.
                              // Desktop retains the title's shared position transition.
                              layoutId={phone ? undefined : title}
                              initial={phone ? { opacity: 0 } : false}
                              animate={{ opacity: 1 }}
                              exit={phone ? { opacity: 0 } : undefined}
                              transition={{ delay: phone ? 0.06 : 0, duration: 0.14 }}
                            >
                              <motion.span layout="position">{t.nav.explore}</motion.span>
                            </motion.span>
                          </Dialog.Title>
                          <Dialog.Close asChild aria-label={t.nav.closeMenu}>
                            <motion.button
                              layoutId={toggle}
                              type="button"
                              style={{ borderRadius: 20 }}
                            >
                              <motion.span
                                layout="position"
                                className="public-menu__toggle-text"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1, transition: { delay: 0.1, duration: 0.18 } }}
                              >
                                {t.nav.close} <span aria-hidden="true">×</span>
                              </motion.span>
                            </motion.button>
                          </Dialog.Close>
                        </div>
                        <motion.div
                          layoutScroll
                          className="public-menu__body"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1, transition: { delay: 0.06, duration: 0.2 } }}
                          exit={{ opacity: 0, transition: { duration: 0.06 } }}
                        >
                          <PublicMenuLinks current={current} pages={pages} onNavigate={close} />
                          <div className="public-menu__secondary">
                            <a href={path("/search")} onClick={close}>
                              <span>{t.nav.search}</span>
                              <Search aria-hidden="true" />
                            </a>
                            <a href={t.home.collegeHref} onClick={close}>
                              <span>{t.nav.backToCollege}</span>
                              <ArrowUpRight aria-hidden="true" />
                            </a>
                            <a href={t.home.universityHref} onClick={close}>
                              <span>{t.nav.backToUniversity}</span>
                              <ArrowUpRight aria-hidden="true" />
                            </a>
                          </div>
                          <div className="public-menu__foot">
                            <a
                              className="public-menu__cta"
                              href={signedIn ? "/workspace" : "/login"}
                              onClick={close}
                            >
                              {signedIn && (
                                <span className="public-menu__cta-dot" aria-hidden="true" />
                              )}
                              {signedIn ? t.nav.workspace : t.nav.login}
                              <ArrowRight aria-hidden="true" />
                            </a>
                          </div>
                        </motion.div>
                      </motion.div>
                    </motion.div>
                  </motion.div>
                </Dialog.Content>
              </Dialog.Portal>
            )}
          </AnimatePresence>
        </Dialog.Root>
        <noscript>
          <nav className="public-menu__fallback" aria-label={t.site.siteNav}>
            {publicSections.map(({ href, current: page }) => (
              <a key={href} href={path(href)}>
                {t.nav[page]}
              </a>
            ))}
            <a href={path("/search")}>{t.nav.search}</a>
            <a href={t.home.collegeHref}>{t.nav.backToCollege}</a>
            <a href={t.home.universityHref}>{t.nav.backToUniversity}</a>
            <a href="/login">{t.nav.login}</a>
          </nav>
        </noscript>
      </motion.div>
    </MotionConfig>
  );
}
