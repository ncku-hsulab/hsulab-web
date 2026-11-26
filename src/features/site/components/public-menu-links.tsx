import { useId, useRef, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { motion, useReducedMotion, type Variants } from "motion/react";
import { ArrowRight, ChevronDown } from "lucide-react";
import { useI18n } from "@/lib/i18n/use-i18n";
import type { MenuPage } from "@/features/site/lib/menu-pages";

export const publicSections = [
  { href: "/", current: "home" },
  { href: "/research", current: "research" },
  { href: "/publications", current: "publications" },
  { href: "/news", current: "news" },
  { href: "/blogs", current: "blogs" },
  { href: "/members", current: "members" },
] as const;
export type PublicSection = (typeof publicSections)[number]["current"];

// Motion owns each row's entrance (opacity/y). Hover feedback lives on the row's children in
// CSS, so the two never write the same element's transform.
const row: Variants = {
  closed: { opacity: 0, y: 10 },
  open: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 320, damping: 26 } },
};
const subRow: Variants = {
  collapsed: { opacity: 0, y: -4, transition: { duration: 0.12 } },
  expanded: { opacity: 1, y: 0, transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] } },
};
const number = (index: number) => String(index + 1).padStart(2, "0");
const trimSlash = (value: string) => (value.length > 1 ? value.replace(/\/+$/, "") : value);

/** The numbered main list: six sections, top-level custom pages, then the pages group. */
export function PublicMenuLinks({
  current,
  pages,
  onNavigate,
}: {
  current?: PublicSection;
  pages: readonly MenuPage[];
  onNavigate: () => void;
}) {
  const { t, path } = useI18n();
  const pathname = trimSlash(useLocation({ select: (location) => location.pathname }));
  const pageHref = (slug: string) => path(`/pages/${encodeURIComponent(slug)}`);
  const isCurrent = (slug: string) => trimSlash(pageHref(slug)) === pathname;
  const main = pages.filter((page) => page.placement === "MAIN");
  const grouped = pages.filter((page) => page.placement === "GROUP");
  return (
    <motion.nav
      className="public-menu__links"
      aria-label={t.site.siteNav}
      initial="closed"
      animate="open"
      variants={{ open: { transition: { staggerChildren: 0.025, delayChildren: 0.1 } } }}
    >
      {publicSections.map(({ href, current: section }, index) => (
        <MenuRow
          key={href}
          href={path(href)}
          index={index}
          label={t.nav[section]}
          current={current === section}
          onNavigate={onNavigate}
        />
      ))}
      {main.map((page, index) => (
        <MenuRow
          key={page.slug}
          href={pageHref(page.slug)}
          index={publicSections.length + index}
          label={page.label}
          current={isCurrent(page.slug)}
          onNavigate={onNavigate}
        />
      ))}
      {grouped.length > 0 && (
        <PageGroup
          index={publicSections.length + main.length}
          label={t.nav.pagesGroup}
          pages={grouped.map((page) => ({
            ...page,
            href: pageHref(page.slug),
            current: isCurrent(page.slug),
          }))}
          onNavigate={onNavigate}
        />
      )}
    </motion.nav>
  );
}

function MenuRow({
  href,
  index,
  label,
  current,
  onNavigate,
}: {
  href: string;
  index: number;
  label: string;
  current: boolean;
  onNavigate: () => void;
}) {
  return (
    <motion.a
      href={href}
      className="public-menu__row"
      aria-current={current ? "page" : undefined}
      variants={row}
      onClick={onNavigate}
    >
      <small aria-hidden="true">{number(index)}</small>
      <span className="public-menu__row-label">{label}</span>
      <ArrowRight className="public-menu__row-go" aria-hidden="true" />
    </motion.a>
  );
}

function PageGroup({
  index,
  label,
  pages,
  onNavigate,
}: {
  index: number;
  label: string;
  pages: readonly (MenuPage & { href: string; current: boolean })[];
  onNavigate: () => void;
}) {
  const reduced = useReducedMotion();
  const panelId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const holdsCurrent = pages.some((page) => page.current);
  // The current page's group starts open, so aria-current is visible without a click.
  const [expanded, setExpanded] = useState(holdsCurrent);
  // Pages arrive after mount: open the group once it turns out to hold the current page.
  const [held, setHeld] = useState(holdsCurrent);
  if (held !== holdsCurrent) {
    setHeld(holdsCurrent);
    if (holdsCurrent) setExpanded(true);
  }
  const height = reduced
    ? { duration: 0 }
    : { type: "spring" as const, stiffness: 420, damping: 40, mass: 0.8 };
  return (
    <motion.div className="public-menu__group" variants={row}>
      <button
        type="button"
        className="public-menu__row"
        aria-expanded={expanded}
        aria-controls={panelId}
        data-holds-current={holdsCurrent || undefined}
        onClick={() => setExpanded((value) => !value)}
      >
        <small aria-hidden="true">{number(index)}</small>
        <span className="public-menu__row-label">{label}</span>
        <motion.span
          className="public-menu__chevron"
          aria-hidden="true"
          initial={false}
          animate={{ rotate: expanded ? 180 : 0 }}
          transition={reduced ? { duration: 0 } : { duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        >
          <ChevronDown />
        </motion.span>
      </button>
      {/* Always mounted so aria-controls resolves; inert keeps collapsed links out of tab order. */}
      <motion.div
        ref={panel}
        id={panelId}
        className="public-menu__group-panel"
        inert={!expanded}
        initial={false}
        animate={expanded ? "expanded" : "collapsed"}
        variants={{
          expanded: {
            height: "auto",
            transition: { height, staggerChildren: reduced ? 0 : 0.03, delayChildren: 0.04 },
          },
          collapsed: { height: 0, transition: { height, staggerChildren: 0 } },
        }}
        onAnimationComplete={(definition) => {
          if (definition === "expanded")
            panel.current?.scrollIntoView({
              block: "nearest",
              behavior: reduced ? "auto" : "smooth",
            });
        }}
      >
        <ul>
          {pages.map((page) => (
            <motion.li key={page.slug} variants={subRow}>
              <a
                href={page.href}
                aria-current={page.current ? "page" : undefined}
                onClick={onNavigate}
              >
                <span className="public-menu__row-label">{page.label}</span>
                <ArrowRight className="public-menu__row-go" aria-hidden="true" />
              </a>
            </motion.li>
          ))}
        </ul>
      </motion.div>
    </motion.div>
  );
}
