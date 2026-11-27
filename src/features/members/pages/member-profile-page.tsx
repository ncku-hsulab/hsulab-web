import type { CSSProperties, ReactNode } from "react";
import { ArrowUpRight, Building2, Copy, Globe, Mail } from "lucide-react";
import { useI18n } from "@/lib/i18n/use-i18n";
import { CopyButton } from "@/components/copy-button";
import { bodyParagraphs } from "@/features/content/server/public-detail.functions";
import type { getPublicMember } from "@/features/members/server/public-members.functions";
import { PublicLayout } from "@/features/site/components/public-layout";
import { EditPencil } from "@/features/site/components/edit-pencil";
import { Photo } from "@/features/members/components/photo";
import { useOutputDialog } from "@/features/publications/components/output-detail";
import { outputPagePath } from "@/features/publications/lib/output-links";

export type Member = Extract<
  Awaited<ReturnType<typeof getPublicMember>>,
  { state: "ready" }
>["member"];

/** One labelled block; the label sits in a sticky column on wide screens. */
function Section({
  id,
  title,
  count,
  children,
}: {
  id: string;
  title: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <section className="profile-section" aria-labelledby={id}>
      <h2 id={id} className="profile-section__label">
        {title}
        {count !== undefined && <span>{String(count).padStart(2, "0")}</span>}
      </h2>
      <div className="profile-section__body">{children}</div>
    </section>
  );
}

function Fact({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? "profile-fact profile-fact--wide" : "profile-fact"}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function MemberProfilePage({ member }: { member: Member }) {
  const { t, path, locale, format } = useI18n();
  const bioLang = member.bioLocale === "en" ? "en" : "zh-Hant";
  const hasBio = Boolean(member.bioHtml || member.bio);
  const emails = [member.publicEmail, member.secondaryEmail].filter(Boolean) as string[];
  const hasFacts = Boolean(
    member.researchInterests || emails.length || member.websiteUrl || member.office,
  );
  const date = new Intl.DateTimeFormat(locale === "en" ? "en" : "zh-TW", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  const outputs = useOutputDialog(member.publications, true);
  let step = 0;
  const reveal = () => ({ "--reveal": step++ }) as CSSProperties;

  return (
    <PublicLayout current="members">
      <a className="public-detail__back" href={path("/members")}>
        {t.members.back}
      </a>
      <header className="profile-hero">
        {/* Their own page opens 我的公開頁; administrators edit anyone's in 成員. */}
        <EditPencil
          className="profile-hero__edit"
          targets={[
            { kind: "profile", id: member.id },
            { kind: "member", id: member.id },
          ]}
          href={([own, admin]) =>
            own
              ? "/workspace/profile"
              : admin
                ? `/workspace/members?id=${encodeURIComponent(member.id)}`
                : null
          }
        />
        <div className="profile-hero__face" style={reveal()}>
          {/* A soft halo: the person's own photo, heavily blurred behind the portrait. */}
          {(member.portraitUrl ?? member.avatarUrl) && (
            <img
              className="profile-hero__halo"
              src={member.portraitUrl ?? member.avatarUrl ?? undefined}
              alt=""
              decoding="async"
            />
          )}
          <Photo src={member.portraitUrl ?? member.avatarUrl} className="profile-hero__photo" />
        </div>
        <div className="profile-hero__text">
          <p className="inner-meta" style={reveal()}>
            {t.members.detailMeta}
          </p>
          {member.title && (
            <p className="profile-hero__role" style={reveal()}>
              {member.title}
            </p>
          )}
          <h1 style={reveal()}>{member.displayName}</h1>
          {member.altName && (
            <p className="profile-hero__alt" style={reveal()}>
              {member.altName}
            </p>
          )}
        </div>
      </header>

      {hasFacts && (
        <dl className="profile-facts" style={reveal()}>
          {member.researchInterests && (
            <Fact label={t.members.interests} wide>
              <p className="profile-fact__lead">{member.researchInterests}</p>
            </Fact>
          )}
          {emails.length > 0 && (
            <Fact label={t.members.email}>
              {emails.map((email) => (
                <span key={email} className="profile-fact__line">
                  <Mail aria-hidden />
                  <a className="profile-link" href={`mailto:${email}`}>
                    {email}
                  </a>
                  <CopyButton
                    className="profile-fact__copy"
                    label={t.members.copyEmail}
                    text={() => email}
                  >
                    <Copy aria-hidden />
                  </CopyButton>
                </span>
              ))}
            </Fact>
          )}
          {member.websiteUrl && (
            <Fact label={t.members.website.replace(" ↗", "")}>
              <span className="profile-fact__line">
                <Globe aria-hidden />
                <a className="profile-link" href={member.websiteUrl} rel="noopener noreferrer">
                  {member.websiteUrl.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
                </a>
                <ArrowUpRight className="profile-fact__out" aria-hidden />
              </span>
            </Fact>
          )}
          {member.office && (
            <Fact label={t.members.office}>
              <span className="profile-fact__line">
                <Building2 aria-hidden />
                <span>{member.office}</span>
              </span>
            </Fact>
          )}
        </dl>
      )}

      <div className="profile-sections">
        {hasBio && (
          <Section id="member-about-title" title={t.members.about}>
            {member.bioLocale !== locale && (
              <p className="profile-note" role="note">
                {format(t.site.onlyIn, { language: t.site.languageName[member.bioLocale] })}
              </p>
            )}
            {member.bioHtml ? (
              <div
                lang={bioLang}
                className="public-detail__body profile-bio"
                dangerouslySetInnerHTML={{ __html: member.bioHtml }}
              />
            ) : (
              <div lang={bioLang} className="public-detail__body profile-bio">
                {bodyParagraphs(member.bio ?? "").map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
              </div>
            )}
          </Section>
        )}

        {member.publications.length > 0 && (
          <Section
            id="member-publications-title"
            title={t.members.publications}
            count={member.publications.length}
          >
            <ol className="profile-works">
              {member.publications.map((publication, index) => {
                const firstOfYear = member.publications[index - 1]?.year !== publication.year;
                return (
                  <li key={publication.id} data-first={firstOfYear || undefined}>
                    <span className="profile-works__year" aria-hidden={!firstOfYear || undefined}>
                      {firstOfYear ? publication.year : ""}
                    </span>
                    <div className="profile-works__item">
                      <a
                        className="profile-works__title"
                        href={path(outputPagePath(publication.slug))}
                        aria-haspopup="dialog"
                        onClick={outputs.open(publication.id)}
                      >
                        <span className="profile-link">{publication.title}</span>
                      </a>
                      {(publication.venue || publication.showcased) && (
                        <small>
                          {publication.venue}
                          {publication.venue && publication.showcased && " · "}
                          {publication.showcased && (
                            <span className="profile-works__badge">{t.publications.showcased}</span>
                          )}
                        </small>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </Section>
        )}

        {member.posts.length > 0 && (
          <Section id="member-posts-title" title={t.members.posts} count={member.posts.length}>
            <ol className="profile-posts">
              {member.posts.map((post) => (
                <li key={post.id}>
                  <a href={path(`/blogs/${encodeURIComponent(post.slug)}`)}>
                    <span className="profile-link">{post.title}</span>
                    {post.publishedAt && (
                      <time dateTime={new Date(post.publishedAt).toISOString()}>
                        {date.format(new Date(post.publishedAt))}
                      </time>
                    )}
                    <ArrowUpRight className="profile-posts__arrow" aria-hidden />
                  </a>
                </li>
              ))}
            </ol>
          </Section>
        )}
      </div>
      {outputs.dialog}
    </PublicLayout>
  );
}
