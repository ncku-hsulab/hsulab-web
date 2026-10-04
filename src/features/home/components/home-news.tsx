import { ArrowUpRight } from "lucide-react";
import type { getNews } from "@/features/content/server/public-posts.functions";
import { localePath, type SiteLocale } from "@/lib/i18n/locales";
import { messages } from "@/lib/i18n/messages";
import styles from "@/features/home/styles/home-news.module.css";

export function HomeNews({
  news,
  locale,
}: {
  news: Awaited<ReturnType<typeof getNews>>;
  locale: SiteLocale;
}) {
  const t = messages[locale];
  const unavailable = news.state === "unavailable";
  const dateFormat = new Intl.DateTimeFormat(locale === "zh" ? "zh-TW" : "en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "Asia/Taipei",
  });

  return (
    <section
      className={`news ${styles.section}`}
      id="news"
      tabIndex={-1}
      aria-labelledby="news-title"
    >
      <div className={`section-meta ${styles.meta}`}>
        <span>{t.home.newsMeta}</span>
        <span aria-hidden="true">NEWS</span>
      </div>
      <div className={styles.layout}>
        <div className={styles.intro}>
          <h2 id="news-title" className={`reveal-heading ${styles.title}`}>
            <span>{t.home.newsTitle}</span>
          </h2>
        </div>
        <div className={styles.content}>
          {unavailable || news.items.length === 0 ? (
            <div className={styles.empty}>
              <h3>{unavailable ? t.home.newsUnavailable : t.home.newsEmpty}</h3>
            </div>
          ) : (
            <ol className={styles.list}>
              {news.items.slice(0, 3).map((item) => (
                <li key={item.slug}>
                  <a
                    className={styles.story}
                    href={localePath(locale, `/news/${encodeURIComponent(item.slug)}`)}
                    lang={
                      item.locale === locale ? undefined : item.locale === "en" ? "en" : "zh-Hant"
                    }
                  >
                    <div className={styles.storyBody}>
                      {item.publishedAt && (
                        <time className={styles.date} dateTime={item.publishedAt}>
                          {dateFormat.format(new Date(item.publishedAt))}
                        </time>
                      )}
                      <h3>{item.title}</h3>
                    </div>
                    <span className={styles.arrow} aria-hidden="true">
                      <ArrowUpRight size={20} />
                    </span>
                  </a>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
      <a className={`section-archive-link ${styles.archive}`} href={localePath(locale, "/news")}>
        <span>{t.home.newsMore}</span>
        <span className={styles.arrow} aria-hidden="true">
          <ArrowUpRight size={20} />
        </span>
      </a>
      <span className={styles.wordmark} aria-hidden="true">
        NEWS
      </span>
    </section>
  );
}
