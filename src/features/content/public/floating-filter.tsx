/**
 * Adapted from Great UI FloatingMenu by Saurabh Sharma (2024–2026).
 * Source: https://www.great-ui.com/r/floating-menu.json
 * License: https://github.com/Saurabh-2607/GreatUI/blob/main/LICENSE
 * Great UI Custom License: application use allowed; no standalone UI-kit redistribution.
 * A bottom capsule that morphs into the filter panel on phones, where a toolbar above the
 * list would push the articles below the fold. Radix Dialog owns focus and dismissal.
 */
import { Dialog } from "radix-ui";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useI18n } from "@/shared/i18n/use-i18n";

const surface = "post-filter-surface";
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
  const setOpen = onOpenChange;
  const filtered = Boolean(current.category || current.tag || query);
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
              <span>{t.search.title}</span>
              {filtered && <span className="floating-filter__dot" aria-hidden="true" />}
            </motion.span>
          </motion.button>
        )}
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
                  document.getElementById("floating-filter-q")?.focus();
                }}
              >
                <motion.div
                  layoutId={surface}
                  layoutCrossfade={false}
                  className="floating-filter__panel"
                  style={{ borderRadius: 28 }}
                >
                  <motion.div
                    layout
                    className="floating-filter__body"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1, transition: { delay: 0.08, duration: 0.2 } }}
                    exit={{ opacity: 0, transition: { duration: 0.06 } }}
                  >
                    <div className="floating-filter__head">
                      <Dialog.Title>{t.posts.filters}</Dialog.Title>
                      <span>{format(t.posts.count, { n: total })}</span>
                      <Dialog.Close className="floating-filter__close">{t.nav.close}</Dialog.Close>
                    </div>
                    <search>
                      <form className="floating-filter__search" action={base} method="get">
                        <label htmlFor="floating-filter-q" className="sr-only">
                          {t.search.label}
                        </label>
                        {current.category && (
                          <input type="hidden" name="category" value={current.category} />
                        )}
                        <input
                          id="floating-filter-q"
                          name="q"
                          type="search"
                          defaultValue={query}
                          maxLength={80}
                          placeholder={t.search.placeholder}
                        />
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
                            aria-current={current.category === category.slug ? "true" : undefined}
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
