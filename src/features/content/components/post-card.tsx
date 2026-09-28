import { useI18n } from "@/lib/i18n/use-i18n";
import { Kind, ListItem, sections, htmlLang } from "@/features/content/lib/post-view";
import { Authors } from "./post-authors";
import { LanguageBadge } from "./language-badge";

export function PostCard({
  post,
  kind,
  featured = false,
}: {
  post: ListItem;
  kind: Kind;
  featured?: boolean;
}) {
  const { t, path } = useI18n();
  const href = path(`${sections[kind]}/${encodeURIComponent(post.slug)}`);
  return (
    <article
      className={featured ? "post-card post-card--featured reveal" : "post-card reveal"}
      lang={htmlLang(post.locale)}
    >
      <div className="post-card__body">
        <p className="post-card__meta">
          {featured && <span className="post-card__flag">{t.posts.latest}</span>}
          {post.publishedAt && (
            <time dateTime={post.publishedAt}>{post.publishedAt.slice(0, 10)}</time>
          )}
          {post.category && <span>{post.category.name}</span>}
          <LanguageBadge locale={post.locale} />
        </p>
        <h2>
          <a href={href}>{post.title}</a>
        </h2>
        <p className="post-card__summary">{post.summary}</p>
        {post.series && (
          <a
            className="post-card__series"
            href={path(`/blogs/series/${encodeURIComponent(post.series.slug)}`)}
          >
            {post.series.title}
            {post.series.position ? ` · ${String(post.series.position).padStart(2, "0")}` : ""}
          </a>
        )}
        <div className="post-card__foot">
          <Authors authors={post.authors} compact />
          <span className="post-card__arrow" aria-hidden="true">
            →
          </span>
        </div>
      </div>
    </article>
  );
}
