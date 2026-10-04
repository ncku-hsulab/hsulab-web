import { Fragment, type CSSProperties } from "react";
import { ArrowDown, ArrowDownRight, ArrowUpRight } from "lucide-react";
import { localePath, type SiteLocale } from "@/lib/i18n/locales";
import { format, messages, type Messages } from "@/lib/i18n/messages";
import type { getNews } from "@/features/content/server/public-posts.functions";
import type { getPublications } from "@/features/publications/server/public-publications.functions";
import { FooterBar } from "@/features/site/components/footer-bar";
import { BrandLink } from "@/features/brand/components/brand-link";
import { Logo } from "@/features/brand/components/logo";
import { MARK_ASPECT } from "@/features/brand/lib/mark";
import { CANVAS_SPAN } from "@/features/brand/lib/mark-intro";

export type HomeData = {
  news: Awaited<ReturnType<typeof getNews>>;
  publications: Awaited<ReturnType<typeof getPublications>>;
};

/**
 * Homepage markup. Motion, the 3D hero and the accordion are attached afterwards by
 * experience.ts, which finds its elements by these ids and classes, so keep them stable.
 */
export function HomeContent({ data, locale }: { data: HomeData; locale: SiteLocale }) {
  const t = messages[locale];
  const path = (to: string) => localePath(locale, to);
  const sections = (
    <>
      <a href={path("/research")}>{t.nav.research}</a>
      <a href={path("/publications")}>{t.nav.publications}</a>
      <a href={path("/news")}>{t.nav.news}</a>
      <a href={path("/blogs")}>{t.nav.blogs}</a>
      <a href={path("/members")}>{t.nav.members}</a>
    </>
  );
  const fields = [
    {
      id: "field-vision",
      title: t.research.vision,
      text: t.research.visionText,
      tags: "COMPUTER VISION / DEEP LEARNING",
    },
    {
      id: "field-language",
      title: t.research.language,
      text: t.research.languageText,
      tags: "NLP / BIOMEDICAL TEXT MINING",
    },
    {
      id: "field-cross",
      title: t.research.cross,
      text: t.research.crossText,
      tags: "HEALTH / SPORTS / COLLABORATION",
    },
  ];
  const shapes = [t.home.shapeVision, t.home.shapeLanguage, t.home.shapeCross];

  return (
    <>
      <a className="skip-link" href="#main-content">
        {t.site.skip}
      </a>

      {/* A full-screen overlay, styled as a grid; <output> would change its display. */}
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role */}
      <div className="loader" id="loader" role="status" aria-label={t.home.loading}>
        {/* The mark is built in 3D on the canvas and lands as the SVG on top of it; the
            wordmark follows, then the pair settles into the header logo. */}
        <span
          className="loader__lockup"
          aria-hidden="true"
          style={{ "--aspect": MARK_ASPECT, "--canvas": CANVAS_SPAN } as CSSProperties}
        >
          <Logo tone="dark" wordmark />
          <canvas className="loader__canvas" />
        </span>
        <button className="loader__skip" type="button">
          {t.home.skipIntro}
        </button>
      </div>

      <header className="site-header" id="site-header" data-public-menu-ready="true">
        <BrandLink
          className="brand"
          href="#top"
          holdHref={path("/brand")}
          label={t.site.brandTop}
          title={t.site.holdHint}
        >
          <Logo tone="dark" wordmark />
        </BrandLink>
        <nav className="site-nav" aria-label={t.site.siteNav}>
          {sections}
        </nav>
      </header>

      <main id="main-content" tabIndex={-1}>
        <section className="hero-stage" id="top" tabIndex={-1} aria-labelledby="hero-title">
          <div className="hero-panel">
            <div className="hero-panel__copy">
              <p className="hero-panel__eyebrow">
                {t.home.affiliation} <span aria-hidden="true">/</span>{" "}
                <a href={t.home.collegeHref}>{t.home.college}</a>
              </p>
              <h1 id="hero-title">
                HSU<span>LAB</span>
                <b>.</b>
              </h1>
              <p className="hero-panel__lede">{t.home.lede}</p>
              <a className="round-link" href="#about" aria-label={t.home.exploreLabel}>
                <span>EXPLORE RESEARCH</span>
                <b aria-hidden="true">
                  <ArrowDownRight size={24} />
                </b>
              </a>
            </div>
            <div className="hero-panel__visual">
              <canvas id="hero-canvas" aria-hidden="true" />
              <div className="particle-fallback" aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
              <div className="visual-caption">
                <span id="visual-caption-label">{t.home.shapeVision}</span>
                <span id="visual-caption-index">FIG. 01 / 03</span>
              </div>
            </div>
            <div className="hero-panel__bottom">
              <div className="visual-controls" aria-label={t.home.shapeControls}>
                {shapes.map((label, index) => (
                  <button
                    key={label}
                    type="button"
                    className={index === 0 ? "is-active" : undefined}
                    aria-pressed={index === 0}
                    data-shape={index}
                    data-label={label}
                  >
                    <span>{String(index + 1).padStart(2, "0")}</span> {label}
                  </button>
                ))}
              </div>
              <span className="scroll-cue">
                {t.home.scroll} <ArrowDown size={17} aria-hidden="true" />
              </span>
            </div>
          </div>
        </section>

        <section
          className="home-about full-section"
          id="about"
          tabIndex={-1}
          aria-labelledby="about-title"
        >
          <div className="section-meta">
            <span>{t.home.overviewMeta}</span>
            <span>HSULAB</span>
          </div>
          <div className="home-about__layout">
            <div className="home-about__content">
              <h2 id="about-title" className="reveal-heading">
                <span>{t.home.overviewTitle1}</span>
                <span>{t.home.overviewTitle2}</span>
              </h2>
              <p className="reveal-scrub">{t.home.overviewText}</p>
            </div>
          </div>
          <a className="section-next" href="#research">
            {t.home.overviewNext} <ArrowDownRight size={20} aria-hidden="true" />
          </a>
        </section>

        <section
          className="home-research full-section"
          id="research"
          tabIndex={-1}
          aria-labelledby="research-title"
        >
          <div className="section-meta">
            <span>{t.home.fieldsMeta}</span>
            <span>FIELDS OF RESEARCH</span>
          </div>
          <div className="home-research__layout">
            <div className="home-research__intro">
              <h2 id="research-title" className="reveal-heading">
                <span>{t.home.fieldsTitle}</span>
              </h2>
            </div>
            <div className="accordion" id="research-accordion">
              {fields.map((field, index) => {
                const open = index === 0;
                return (
                  <div
                    key={field.id}
                    className={open ? "accordion__item is-open" : "accordion__item"}
                  >
                    <h3>
                      <button type="button" aria-expanded={open} aria-controls={field.id}>
                        <span className="accordion__num">{String(index + 1).padStart(2, "0")}</span>
                        <span>{field.title}</span>
                        <i aria-hidden="true">{open ? "−" : "+"}</i>
                      </button>
                    </h3>
                    <div
                      className="accordion__body"
                      id={field.id}
                      aria-hidden={!open}
                      inert={!open}
                    >
                      <div className="accordion__inner">
                        <div className="accordion__content">
                          <p>{field.text}</p>
                          <span>{field.tags}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <a className="section-next" href={path("/research")}>
            {t.home.fieldsMore} <ArrowUpRight size={20} aria-hidden="true" />
          </a>
        </section>

        <section
          className="news editorial-section"
          id="news"
          tabIndex={-1}
          aria-labelledby="news-title"
        >
          <div className="section-meta">
            <span>{t.home.newsMeta}</span>
            <span>NEWS</span>
          </div>
          <div className="editorial-heading">
            <h2 id="news-title" className="reveal-heading">
              <span>{t.home.newsTitle}</span>
            </h2>
          </div>
          <LatestNews news={data.news} locale={locale} t={t} />
          <a className="section-archive-link" href={path("/news")}>
            {t.home.newsMore} <ArrowUpRight size={20} aria-hidden="true" />
          </a>
        </section>

        <section
          className="publications editorial-section"
          id="publications"
          tabIndex={-1}
          aria-labelledby="publications-title"
        >
          <div className="section-meta">
            <span>{t.home.publicationsMeta}</span>
            <span>SELECTED PUBLICATIONS</span>
          </div>
          <div className="editorial-heading">
            <h2 id="publications-title" className="reveal-heading">
              <span>{t.home.publicationsTitle}</span>
            </h2>
          </div>
          <ol className="publication-list">
            <SelectedPublications publications={data.publications} t={t} />
          </ol>
          <a className="section-archive-link" href={path("/publications")}>
            {t.home.publicationsMore} <ArrowUpRight size={20} aria-hidden="true" />
          </a>
        </section>

        <footer className="site-footer">
          <span className="site-footer__brand">
            HSULAB<span>.</span>
          </span>
          <div className="site-footer__bar">
            <FooterBar
              links={sections}
              navLabel={t.site.footerNav}
              affiliation={t.home.affiliation}
              assets={{ href: path("/brand"), label: t.site.brandAssets }}
              backToTop={t.site.backToTop}
            />
          </div>
        </footer>
      </main>
    </>
  );
}

function LatestNews({
  news,
  locale,
  t,
}: {
  news: HomeData["news"];
  locale: SiteLocale;
  t: Messages;
}) {
  if (news.state === "unavailable" || news.items.length === 0)
    return (
      <div className="empty-news">
        <span className="empty-news__symbol" aria-hidden="true">
          ○
        </span>
        <div>
          <h3>{news.state === "unavailable" ? t.home.newsUnavailable : t.home.newsEmpty}</h3>
        </div>
      </div>
    );
  return (
    <ol className="home-news-list">
      {news.items.slice(0, 3).map((item) => (
        <li key={item.slug}>
          <a
            href={localePath(locale, `/news/${encodeURIComponent(item.slug)}`)}
            // A missing translation is listed in its own language.
            lang={item.locale === locale ? undefined : item.locale === "en" ? "en" : "zh-Hant"}
          >
            <span>{item.publishedAt ? item.publishedAt.slice(0, 10) : t.nav.news}</span>
            <h3>{item.title}</h3>
            <ArrowUpRight size={20} aria-hidden="true" />
          </a>
        </li>
      ))}
    </ol>
  );
}

function SelectedPublications({
  publications,
  t,
}: {
  publications: HomeData["publications"];
  t: Messages;
}) {
  if (publications.state === "unavailable")
    return <li className="publication-empty">{t.home.publicationsUnavailable}</li>;
  if (publications.items.length === 0)
    return <li className="publication-empty">{t.home.publicationsEmpty}</li>;
  return publications.items.slice(0, 3).map((item) => {
    const href =
      item.doiVerified && item.doi && /^10\.\d{4,9}\/\S+$/i.test(item.doi)
        ? `https://doi.org/${encodeURIComponent(item.doi)}`
        : null;
    // Type labels stay in English capitals on the homepage in both languages (design).
    const typeLabel = messages.en.publications.types[item.type].toUpperCase();
    return (
      <li key={item.id}>
        <article className="publication">
          <span className="publication__year">{item.year}</span>
          <div>
            <p className="publication__type">
              {typeLabel} / {item.venue}
            </p>
            <h3>{item.title}</h3>
            <p className="publication__authors">
              <AuthorLine authors={item.authors} t={t} />
            </p>
          </div>
          {href && (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={format(t.home.openDoi, { title: item.title })}
            >
              DOI <ArrowUpRight size={20} aria-hidden="true" />
            </a>
          )}
        </article>
      </li>
    );
  });
}

/** First three authors, lab members in bold, then "and N more". */
function AuthorLine({
  authors,
  t,
}: {
  authors: { name: string; labMember: boolean }[];
  t: Messages;
}) {
  return (
    <>
      {authors.slice(0, 3).map((author, index) => (
        <Fragment key={index}>
          {index > 0 && ", "}
          {author.labMember ? <strong>{author.name}</strong> : author.name}
        </Fragment>
      ))}
      {authors.length > 3 && ` ${format(t.publications.moreAuthors, { n: authors.length - 3 })}`}
    </>
  );
}
