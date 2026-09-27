import { createFileRoute, notFound } from "@tanstack/react-router";
import { bodyParagraphs, detailDescription } from "../../public-detail.functions";
import { getPublicMember } from "../../public-content.functions";
import { PublicLayout } from "../../public-layout";
import { messages } from "../../i18n/messages";
import { useI18n } from "../../i18n/use-i18n";
import { langOf } from "../../posts/post-route";
import { jsonLd } from "../../structured-data";
import detailCss from "../../public-detail.css?url";

export const Route = createFileRoute("/$lang/members/$id")({
  loader: async ({ params }) => {
    const result = await getPublicMember({ data: { id: params.id, locale: langOf(params.lang) } });
    if (result.state === "not-found") throw notFound();
    if (result.state === "unavailable") throw new Error("Public member unavailable");
    return result.member;
  },
  head: ({ loaderData, params }) => {
    const t = messages[langOf(params.lang)];
    const member = loaderData;
    const title = member ? `${member.displayName} — HsuLab` : `${t.nav.members} — HsuLab`;
    const description = member
      ? detailDescription(member.displayName, member.bio || member.title || "")
      : t.members.unavailable;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "profile" },
        ...(member?.canonicalUrl ? [{ property: "og:url", content: member.canonicalUrl }] : []),
        ...(member ? [] : [{ name: "robots", content: "noindex" }]),
      ],
      links: [
        { rel: "stylesheet", href: detailCss },
        ...(member?.canonicalUrl ? [{ rel: "canonical", href: member.canonicalUrl }] : []),
      ],
      scripts: member
        ? [
            {
              type: "application/ld+json",
              children: jsonLd({
                "@context": "https://schema.org",
                "@type": "Person",
                name: member.displayName,
                ...(member.title ? { jobTitle: member.title } : {}),
                ...(member.bio ? { description: member.bio } : {}),
                ...(member.canonicalUrl ? { url: member.canonicalUrl } : {}),
              }),
            },
          ]
        : [],
    };
  },
  errorComponent: MemberError,
  component: MemberDetail,
});

function MemberError() {
  const { t } = useI18n();
  return (
    <PublicLayout current="members">
      <output>{t.members.unavailable}</output>
    </PublicLayout>
  );
}

function MemberDetail() {
  const member = Route.useLoaderData();
  const { t, path, locale, format } = useI18n();
  const bioLang = member.bioLocale === "en" ? "en" : "zh-Hant";
  return (
    <PublicLayout current="members">
      <a className="public-detail__back" href={path("/members")}>
        {t.members.back}
      </a>
      <article className="public-detail">
        <div className="inner-meta">{t.members.detailMeta}</div>
        <h1>{member.displayName}</h1>
        {member.title && <p className="inner-intro">{member.title}</p>}
        {member.bioLocale !== locale && (member.bioHtml || member.bio) && (
          <p className="inner-intro" role="note">
            {format(t.site.onlyIn, { language: t.site.languageName[member.bioLocale] })}
          </p>
        )}
        {member.bioHtml ? (
          <div
            lang={bioLang}
            className="public-detail__body"
            dangerouslySetInnerHTML={{ __html: member.bioHtml }}
          />
        ) : (
          member.bio && (
            <div lang={bioLang} className="public-detail__body">
              {bodyParagraphs(member.bio).map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>
          )
        )}
        {(member.publicEmail || member.secondaryEmail || member.websiteUrl || member.office) && (
          <section>
            <h2>{t.members.contact}</h2>
            {member.publicEmail && (
              <p>
                <a href={`mailto:${member.publicEmail}`}>{member.publicEmail}</a>
              </p>
            )}
            {member.secondaryEmail && (
              <p>
                <a href={`mailto:${member.secondaryEmail}`}>{member.secondaryEmail}</a>
              </p>
            )}
            {member.websiteUrl && (
              <p>
                <a href={member.websiteUrl} rel="noopener noreferrer">
                  {t.members.website}
                </a>
              </p>
            )}
            {member.office && <p>{member.office}</p>}
          </section>
        )}
        {member.researchInterests && (
          <section>
            <h2>{t.members.interests}</h2>
            <p>{member.researchInterests}</p>
          </section>
        )}
        {member.publications.length > 0 && (
          <section aria-labelledby="member-publications-title">
            <h2 id="member-publications-title">{t.members.publications}</h2>
            <ol className="public-content-list">
              {member.publications.map((publication) => (
                <li key={publication.id}>
                  <a href={path(`/publications#publication-${encodeURIComponent(publication.id)}`)}>
                    {publication.title}
                  </a>
                  <p>
                    {publication.year} · {publication.venue}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        )}
        {member.posts.length > 0 && (
          <section aria-labelledby="member-posts-title">
            <h2 id="member-posts-title">{t.members.posts}</h2>
            <ul className="public-content-list">
              {member.posts.map((post) => (
                <li key={post.id}>
                  <a href={path(`/blogs/${encodeURIComponent(post.slug)}`)}>{post.title}</a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </article>
    </PublicLayout>
  );
}
