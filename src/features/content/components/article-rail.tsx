import { useI18n } from "@/lib/i18n/use-i18n";
import { outputHref } from "@/features/publications/lib/output-links";
import { CopyButton } from "@/components/copy-button";
import { track } from "@/features/analytics/lib/events";
import { SideSection } from "@/features/content/components/side-section";
import { postApa, postBibtex } from "@/features/content/lib/citation";
import { type Kind, type Post, sections } from "@/features/content/lib/post-view";

/**
 * Reading companions beside the article: series, related research and citation tools.
 * Wide screens keep it in a sticky right column; narrower ones read it after the article.
 */
export function ArticleRail({ kind, post }: { kind: Kind; post: Post }) {
  const { t, path } = useI18n();
  const projects = post.publications.filter((item) => item.type === "PROJECT");
  const publications = post.publications.filter((item) => item.type !== "PROJECT");
  const seriesHref = (entry: { kind: Kind; slug: string }) =>
    path(`${sections[entry.kind]}/${encodeURIComponent(entry.slug)}`);
  // The canonical address: the post's own language, whichever language is being browsed.
  const url = () =>
    `${post.origin ?? window.location.origin}/${post.locale}${sections[kind]}/${encodeURIComponent(post.slug)}`;
  const citable = () => ({ ...post, url: url() });
  const outputLink = (output: { id: string; slug: string; showcased: boolean }) =>
    path(outputHref(output));

  return (
    <aside className="article-rail" aria-label={t.posts.tools}>
      {post.series && post.series.posts.length > 1 && (
        <SideSection title={t.posts.seriesContents} kicker={post.series.title}>
          <ol className="post-series-list">
            {post.series.posts.map((entry, index) => (
              <li
                key={`${entry.kind}:${entry.slug}`}
                aria-current={entry.current ? "page" : undefined}
              >
                <span>{String(index + 1).padStart(2, "0")}</span>
                {entry.current ? (
                  <strong>{entry.title}</strong>
                ) : (
                  <a href={seriesHref(entry)}>{entry.title}</a>
                )}
              </li>
            ))}
          </ol>
        </SideSection>
      )}
      {projects.length > 0 && (
        <SideSection title={t.posts.relatedProjects}>
          <ul className="post-related">
            {projects.map((project) => (
              <li key={project.id}>
                <span>{project.year}</span>
                <a href={outputLink(project)}>{project.title}</a>
              </li>
            ))}
          </ul>
        </SideSection>
      )}
      {publications.length > 0 && (
        <SideSection title={t.posts.relatedPublications}>
          <ul className="post-related">
            {publications.map((publication) => (
              <li key={publication.id}>
                <span>
                  {publication.year} · {t.publications.types[publication.type]}
                </span>
                <a href={outputLink(publication)}>{publication.title}</a>
                {publication.venue && <small>{publication.venue}</small>}
              </li>
            ))}
          </ul>
        </SideSection>
      )}
      <SideSection title={t.posts.tools}>
        <div className="article-tools">
          <CopyButton
            text={url}
            label={t.posts.copyLink}
            onCopied={() => track("share", { method: "link" })}
          />
          <CopyButton
            text={() => postApa(citable())}
            label={t.posts.copyApa}
            onCopied={() => track("share", { method: "apa" })}
          />
          <CopyButton
            text={() => postBibtex(citable())}
            label={t.posts.copyBibtex}
            onCopied={() => track("share", { method: "bibtex" })}
            preview={`BibTeX · ${post.title}`}
          />
          <a href="#top">{t.site.backToTop}</a>
        </div>
      </SideSection>
    </aside>
  );
}
