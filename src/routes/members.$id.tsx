import { createFileRoute, notFound } from "@tanstack/react-router";
import { bodyParagraphs, detailDescription } from "../public-detail.functions";
import { getPublicMember } from "../public-content.functions";
import { PublicLayout } from "../public-layout";
import { jsonLd } from "../structured-data";
import detailCss from "../public-detail.css?url";

export const Route = createFileRoute("/members/$id")({
  loader: async ({ params }) => {
    const result = await getPublicMember({ data: { id: params.id } });
    if (result.state === "not-found") throw notFound();
    if (result.state === "unavailable") throw new Error("Public member unavailable");
    return result.member;
  },
  head: ({ loaderData }) => {
    const member = loaderData;
    const title = member ? `${member.displayName} — HsuLab` : "成員 — HsuLab";
    const description = member
      ? detailDescription(member.displayName, member.bio || member.title || "")
      : "成員資料暫時無法讀取。";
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
  errorComponent: () => (
    <PublicLayout current="members">
      <output>成員資料暫時無法讀取，請稍後再試。</output>
    </PublicLayout>
  ),
  component: MemberDetail,
});

function MemberDetail() {
  const member = Route.useLoaderData();
  return (
    <PublicLayout current="members">
      <a className="public-detail__back" href="/members">
        ← 成員
      </a>
      <article className="public-detail">
        <div className="inner-meta">MEMBER / HSULAB</div>
        <h1>{member.displayName}</h1>
        {member.title && <p className="inner-intro">{member.title}</p>}
        {member.bioHtml ? (
          <div
            className="public-detail__body"
            dangerouslySetInnerHTML={{ __html: member.bioHtml }}
          />
        ) : (
          member.bio && (
            <div className="public-detail__body">
              {bodyParagraphs(member.bio).map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>
          )
        )}
        {(member.publicEmail || member.secondaryEmail || member.websiteUrl || member.office) && (
          <section>
            <h2>聯絡方式</h2>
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
                  個人網站 ↗
                </a>
              </p>
            )}
            {member.office && <p>{member.office}</p>}
          </section>
        )}
        {member.researchInterests && (
          <section>
            <h2>研究興趣</h2>
            <p>{member.researchInterests}</p>
          </section>
        )}
        {member.publications.length > 0 && (
          <section aria-labelledby="member-publications-title">
            <h2 id="member-publications-title">相關發表</h2>
            <ol className="public-content-list">
              {member.publications.map((publication) => (
                <li key={publication.id}>
                  <a href={`/publications#publication-${encodeURIComponent(publication.id)}`}>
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
            <h2 id="member-posts-title">文章</h2>
            <ul className="public-content-list">
              {member.posts.map((post) => (
                <li key={post.id}>
                  <a href={`/blogs/${encodeURIComponent(post.slug)}`}>{post.title}</a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </article>
    </PublicLayout>
  );
}
