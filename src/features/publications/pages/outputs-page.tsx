import { useEffect, useRef, useState } from "react";
import { MotionConfig, motion, useReducedMotion } from "motion/react";
import { useI18n } from "@/lib/i18n/use-i18n";
import type { getPublications } from "@/features/publications/server/public-publications.functions";
import { PublicLayout } from "@/features/site/components/public-layout";
import { OutputLinks, useOutputDialog } from "@/features/publications/components/output-detail";
import { outputPagePath } from "@/features/publications/lib/output-links";
import { memberPagePath } from "@/features/members/lib/member-links";

type Listing = Awaited<ReturnType<typeof getPublications>>;
type Output = Listing["items"][number];
type Author = Output["authors"][number];

/** Follows an element's rendered height, so a wrapper can animate to it. */
function useHeight<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [height, setHeight] = useState<number | null>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, height] as const;
}

/** First three authors, lab members emphasised; the rest behind "+N more". */
export function AuthorNames({ authors }: { authors: Author[] }) {
  const { t, format, path } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const [list, height] = useHeight<HTMLParagraphElement>();
  const reduced = useReducedMotion();
  // Clip only while the height moves, so focus rings and underlines are not cut at rest.
  const [moving, setMoving] = useState(false);
  const shown = expanded ? authors : authors.slice(0, 3);
  const hidden = authors.length - 3;
  if (!authors.length) return null;
  // The wrapper eases to the list's new height instead of the list snapping open; the
  // names revealed by "more" fade in as the space opens. SSR and first paint use auto.
  return (
    <motion.div
      className="output-authors-frame"
      initial={false}
      animate={{ height: height ?? "auto" }}
      transition={reduced ? { duration: 0 } : { duration: 0.32, ease: [0.2, 0.8, 0.2, 1] }}
      style={{ overflow: moving ? "hidden" : "visible" }}
      onAnimationStart={() => setMoving(true)}
      onAnimationComplete={() => setMoving(false)}
    >
      <p ref={list} className="output-authors">
        <span className="sr-only">{t.publications.authorsLabel}: </span>
        {shown.map((author, index) => {
          const name = author.memberSlug ? (
            <a href={path(memberPagePath(author.memberSlug))}>{author.name}</a>
          ) : (
            author.name
          );
          return (
            <motion.span
              key={`${author.name}-${index}`}
              initial={index < 3 ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: reduced ? 0 : 0.24, delay: reduced ? 0 : 0.06 }}
            >
              {index > 0 && ", "}
              {author.labMember ? <strong title={t.publications.lab}>{name}</strong> : name}
            </motion.span>
          );
        })}
        {hidden > 0 && (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((open) => !open)}
          >
            {expanded
              ? t.publications.fewerAuthors
              : format(t.publications.moreAuthors, { n: hidden })}
          </button>
        )}
      </p>
    </motion.div>
  );
}

function OutputItem({
  output,
  enter,
  onOpen,
}: {
  output: Output;
  enter: boolean;
  onOpen: ReturnType<typeof useOutputDialog>["open"];
}) {
  const { t, path } = useI18n();
  return (
    // Filtering glides the remaining items into place; items it adds fade in. The first
    // render is never hidden, so server HTML is readable before scripts run.
    <motion.li
      layout="position"
      initial={enter ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      className="output-item"
      id={`publication-${output.id}`}
    >
      <p className="output-item__meta">
        <span className="output-type">{t.publications.types[output.type]}</span>
        {output.venue && <span>{output.venue}</span>}
      </p>
      <h3 className="output-item__title">
        <a
          href={path(outputPagePath(output.slug))}
          aria-haspopup="dialog"
          onClick={onOpen(output.id)}
        >
          {output.title}
        </a>
      </h3>
      <AuthorNames authors={output.authors} />
      {output.progress && (
        <p className="output-progress">
          <span>{t.publications.progress}</span>
          {output.progress}
        </p>
      )}
      <OutputLinks output={output} />
      {output.posts.length > 0 && (
        <p className="output-related">
          <span className="output-related__label">{t.publications.related}</span>
          {output.posts.map((post) => (
            <a
              key={`${post.kind}:${post.slug}`}
              href={path(
                `/${post.kind === "news" ? "news" : "blogs"}/${encodeURIComponent(post.slug)}`,
              )}
            >
              <span>{post.title}</span>
              <span aria-hidden="true" className="output-related__arrow">
                →
              </span>
            </a>
          ))}
        </p>
      )}
    </motion.li>
  );
}

export function OutputsPage({ result }: { result: Listing }) {
  const { t, format } = useI18n();
  const [type, setType] = useState<"all" | Output["type"]>("all");
  const [filtered, setFiltered] = useState(false);
  const detail = useOutputDialog(result.items, false);
  // Arriving from a link (home, search, a member page) glides to the entry and plays one
  // brief wash once it settles; nothing stays highlighted. Router navigation does not
  // update `:target`, so the hash is read here and the mark is set on the element directly.
  useEffect(() => {
    let timer = 0;
    let marked: HTMLElement | null = null;
    let onSettled: (() => void) | null = null;
    const stop = () => {
      window.clearTimeout(timer);
      if (onSettled) window.removeEventListener("scrollend", onSettled);
      onSettled = null;
    };
    const arrive = () => {
      stop();
      if (!location.hash.startsWith("#publication-")) return;
      const element = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (!element) return;
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      element.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
      onSettled = () => {
        stop();
        marked?.removeAttribute("data-arrived");
        void element.offsetWidth; // restart the wash when the same entry is linked again
        element.setAttribute("data-arrived", "");
        marked = element;
      };
      window.addEventListener("scrollend", onSettled, { once: true });
      // Already in place (no scroll) or no `scrollend` support.
      timer = window.setTimeout(onSettled, still ? 0 : 650);
    };
    const clear = (event: AnimationEvent) => {
      if (event.animationName === "output-arrive") marked?.removeAttribute("data-arrived");
    };
    arrive();
    window.addEventListener("hashchange", arrive);
    document.addEventListener("animationend", clear);
    return () => {
      stop();
      window.removeEventListener("hashchange", arrive);
      document.removeEventListener("animationend", clear);
    };
  }, []);
  const items = result.items.filter((output) => type === "all" || output.type === type);
  const counts = new Map<string, number>();
  for (const output of result.items) counts.set(output.type, (counts.get(output.type) ?? 0) + 1);
  const years = [...new Set(items.map((output) => output.year))];
  return (
    <PublicLayout current="publications">
      <MotionConfig reducedMotion="user">
        <div className="inner-meta">{t.publications.meta}</div>
        <h1>{t.nav.publications}</h1>
        {result.state === "unavailable" ? (
          <output className="inner-empty">
            <span aria-hidden="true">!</span>
            <p>{t.publications.unavailable}</p>
          </output>
        ) : result.items.length === 0 ? (
          <output className="inner-empty">
            <span aria-hidden="true">○</span>
            <p>{t.publications.empty}</p>
          </output>
        ) : (
          <>
            <div className="output-filter" role="toolbar" aria-label={t.publications.categories}>
              {(["all", ...Object.keys(t.publications.types)] as const).map((key) => {
                const count = key === "all" ? result.items.length : (counts.get(key) ?? 0);
                if (key !== "all" && !count) return null;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={type === key}
                    onClick={() => {
                      setFiltered(true);
                      setType(key as typeof type);
                    }}
                  >
                    {key === "all"
                      ? t.publications.all
                      : t.publications.types[key as Output["type"]]}
                    <span>{count}</span>
                  </button>
                );
              })}
            </div>
            <p className="sr-only" aria-live="polite">
              {format(t.publications.count, { n: items.length })}
            </p>
            <div className="output-years">
              {years.map((year) => {
                const group = items.filter((output) => output.year === year);
                return (
                  <motion.section
                    key={year}
                    layout="position"
                    className="output-year"
                    aria-labelledby={`output-year-${year}`}
                  >
                    <div className="output-year__head">
                      <h2 id={`output-year-${year}`} className="output-year__label">
                        {year}
                      </h2>
                      <p className="output-year__count">
                        {format(t.publications.count, { n: group.length })}
                      </p>
                    </div>
                    <div className="output-year__body">
                      {/* The bracket that ties every item to the year draws in once. */}
                      <motion.span
                        aria-hidden="true"
                        className="output-year__rule"
                        initial={{ scaleY: 0 }}
                        whileInView={{ scaleY: 1 }}
                        viewport={{ once: true, margin: "0px 0px -15% 0px" }}
                        transition={{ duration: 0.7, ease: [0.2, 0.8, 0.2, 1] }}
                      />
                      <ol className="output-items">
                        {group.map((output) => (
                          <OutputItem
                            key={output.id}
                            output={output}
                            enter={filtered}
                            onOpen={detail.open}
                          />
                        ))}
                      </ol>
                    </div>
                  </motion.section>
                );
              })}
            </div>
          </>
        )}
      </MotionConfig>
      {detail.dialog}
    </PublicLayout>
  );
}
