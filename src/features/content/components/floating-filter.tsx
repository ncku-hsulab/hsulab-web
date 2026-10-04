/**
 * Adapted from Great UI FloatingMenu by Saurabh Sharma (2024–2026).
 * Source: https://www.great-ui.com/r/floating-menu.json
 * License: https://github.com/Saurabh-2607/GreatUI/blob/main/LICENSE
 * Great UI Custom License: application use allowed; no standalone UI-kit redistribution.
 * A bottom capsule that morphs into the filter panel on phones, where a toolbar above the
 * list would push the articles below the fold. Radix Dialog owns focus and dismissal.
 */
import { useId, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { Dialog } from "radix-ui";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useI18n } from "@/lib/i18n/use-i18n";
import { useVisualViewport } from "@/hooks/use-visual-viewport";

const morph = { type: "spring" as const, stiffness: 320, damping: 34, mass: 0.9 };

export function FloatingFilter({
  base,
  categories,
  current,
  query,
  total,
  seriesHref,
  hrefFor,
  open,
  onOpenChange,
}: {
  base: string;
  categories: { slug: string; name: string }[];
  current: { category: string; tag: string };
  query: string;
  total: number;
  seriesHref: string | null;
  hrefFor: (filters: { q?: string; category?: string }) => string;
  /** Controlled so the search button in the tabs can open the same panel. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, format } = useI18n();
  const router = useRouter();
  const setOpen = onOpenChange;
  const surface = `${useId()}-${base}-filter`;
  const input = useRef<HTMLInputElement>(null);
  const viewportStyle = useVisualViewport(open);
  const [draft, setDraft] = useState(query);
  const [wasOpen, setWasOpen] = useState(open);
  // Each opening starts from the query in the URL, not a draft left from last time.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setDraft(query);
  }
  const filtered = Boolean(current.category || current.tag || query);
  // Once a filter is on, the capsule says what it is instead of repeating "Search".
  const applied = [
    query && `“${query}”`,
    current.tag && `#${current.tag}`,
    categories.find((category) => category.slug === current.category)?.name,
  ].filter((part): part is string => Boolean(part));
  return (
    <MotionConfig reducedMotion="user" transition={morph}>
      <div className="floating-filter">
        {!open && (
          <motion.button
            type="button"
            layoutId={surface}
            layoutCrossfade={false}
            className="floating-filter__pill"
            // The real radius (half of 52px): morphing from a clamped 999px looks round until the end.
            style={{ borderRadius: 26 }}
            aria-haspopup="dialog"
            aria-label={applied.length ? `${t.posts.filters}: ${applied.join(", ")}` : undefined}
            onClick={() => setOpen(true)}
          >
            <motion.span layout="position" className="floating-filter__pill-inner">
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <circle
                  cx="8.5"
                  cy="8.5"
                  r="5.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                />
                <path
                  d="m13 13 4 4"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
              {applied.length ? (
                <>
                  <span className="floating-filter__current">{applied[0]}</span>
                  {applied.length > 1 && (
                    <span className="floating-filter__more">+{applied.length - 1}</span>
                  )}
                  {/* Only shown when the viewport is too narrow for the summary. */}
                  <span className="floating-filter__dot" aria-hidden="true" />
                </>
              ) : (
                <span>{t.search.title}</span>
              )}
            </motion.span>
          </motion.button>
        )}
        {/* Server HTML shows it outright; only a filter applied later animates it in. */}
        <AnimatePresence initial={false}>
          {filtered && !open && (
            <motion.button
              type="button"
              key="clear"
              className="floating-filter__clear"
              aria-label={t.posts.clearFilters}
              title={t.posts.clearFilters}
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              onClick={() => {
                setDraft("");
                void router.navigate({ href: base, resetScroll: false });
              }}
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path
                  d="m6 6 8 8m0-8-8 8"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            </motion.button>
          )}
        </AnimatePresence>
      </div>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <AnimatePresence>
          {open && (
            <Dialog.Portal forceMount>
              <Dialog.Overlay asChild forceMount>
                <motion.div
                  className="floating-filter__backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0, transition: { duration: 0.12 } }}
                />
              </Dialog.Overlay>
              <Dialog.Content
                asChild
                forceMount
                aria-describedby={undefined}
                onOpenAutoFocus={(event) => {
                  // Opening search means the visitor wants to type.
                  event.preventDefault();
                  input.current?.focus({ preventScroll: true });
                }}
              >
                <motion.div
                  layoutRoot
                  className="floating-filter__panel"
                  style={{ ...viewportStyle, borderRadius: 28 }}
                >
                  {/* Content lives inside the projected surface, so overflow clips it to the
                      surface's animated bounds; the inner layer only undoes the scale and is
                      anchored bottom-centre, where the capsule grows from. */}
                  <motion.div
                    layoutId={surface}
                    layoutCrossfade={false}
                    className="floating-filter__surface"
                    style={{ borderRadius: 28 }}
                  >
                    <motion.div
                      layout="position"
                      layoutAnchor={{ x: 0.5, y: 1 }}
                      className="floating-filter__inner"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1, transition: { delay: 0.06, duration: 0.2 } }}
                    >
                      <div
                        className="floating-filter__body"
                        // Chips and "clear" navigate in place (SiteNavigation); fold the panel
                        // back into the capsule instead of leaving it open over the new list.
                        onClickCapture={(event) => {
                          if (event.target instanceof Element && event.target.closest("a"))
                            setOpen(false);
                        }}
                      >
                        <div className="floating-filter__head">
                          <Dialog.Title>{t.posts.filters}</Dialog.Title>
                          <span>{format(t.posts.count, { n: total })}</span>
                          <Dialog.Close className="floating-filter__close">
                            {t.nav.close}
                          </Dialog.Close>
                        </div>
                        <search>
                          <form
                            className="floating-filter__search"
                            action={base}
                            method="get"
                            // The GET form stays as the no-JS path; with JS, morph closed and
                            // swap only the query instead of reloading the document.
                            onSubmit={(event) => {
                              event.preventDefault();
                              const q = String(
                                new FormData(event.currentTarget).get("q") ?? "",
                              ).trim();
                              setOpen(false);
                              void router.navigate({
                                href: hrefFor({ q, category: current.category }),
                                resetScroll: false,
                              });
                            }}
                          >
                            <label htmlFor="floating-filter-q" className="sr-only">
                              {t.search.label}
                            </label>
                            {current.category && (
                              <input type="hidden" name="category" value={current.category} />
                            )}
                            <span className="floating-filter__field">
                              <input
                                ref={input}
                                id="floating-filter-q"
                                name="q"
                                type="search"
                                value={draft}
                                onChange={(event) => setDraft(event.target.value)}
                                maxLength={80}
                                enterKeyHint="search"
                                placeholder={t.search.placeholder}
                              />
                              {draft && (
                                <button
                                  type="button"
                                  className="floating-filter__field-clear"
                                  aria-label={t.posts.clearQuery}
                                  onClick={() => {
                                    setDraft("");
                                    input.current?.focus({ preventScroll: true });
                                  }}
                                >
                                  <svg viewBox="0 0 20 20" aria-hidden="true">
                                    <path
                                      d="m6 6 8 8m0-8-8 8"
                                      stroke="currentColor"
                                      strokeWidth="1.8"
                                      strokeLinecap="round"
                                    />
                                  </svg>
                                </button>
                              )}
                            </span>
                            <button type="submit">{t.search.submit}</button>
                          </form>
                        </search>
                        {categories.length > 0 && (
                          <nav className="floating-filter__chips" aria-label={t.posts.categories}>
                            <a
                              href={hrefFor({ q: query })}
                              aria-current={!current.category && !current.tag ? "true" : undefined}
                            >
                              {t.posts.all}
                            </a>
                            {categories.map((category) => (
                              <a
                                key={category.slug}
                                href={hrefFor({ q: query, category: category.slug })}
                                aria-current={
                                  current.category === category.slug ? "true" : undefined
                                }
                              >
                                {category.name}
                              </a>
                            ))}
                          </nav>
                        )}
                        <div className="floating-filter__foot">
                          {seriesHref && (
                            <a href={seriesHref}>
                              {t.posts.browseSeries} <span aria-hidden="true">→</span>
                            </a>
                          )}
                          {filtered && <a href={base}>{t.posts.clearFilters}</a>}
                        </div>
                      </div>
                    </motion.div>
                  </motion.div>
                </motion.div>
              </Dialog.Content>
            </Dialog.Portal>
          )}
        </AnimatePresence>
      </Dialog.Root>
    </MotionConfig>
  );
}
