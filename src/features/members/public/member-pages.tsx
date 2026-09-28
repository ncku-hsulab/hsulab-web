import type { ReactNode } from "react";
import { useI18n } from "@/shared/i18n/use-i18n";
import { bodyParagraphs } from "@/features/content/server/public-detail.functions";
import type {
  getMembers,
  getPublicMember,
} from "@/features/members/server/public-members.functions";
import { PublicLayout } from "@/features/site/public-layout";

type Listing = Awaited<ReturnType<typeof getMembers>>;
type Member = Extract<Awaited<ReturnType<typeof getPublicMember>>, { state: "ready" }>["member"];

/** Initials stand in for a portrait: no photo is invented for anyone. */
export function initials(name: string) {
  const words = name
    .trim()
    .split(/[\s-]+/)
    .filter(Boolean);
  if (!words.length) return "·";
  if (/^[\p{Script=Han}]/u.test(words[0]!)) return Array.from(words[0]!).slice(-2).join("");
  return (words[0]![0]! + (words.length > 1 ? words.at(-1)![0]! : "")).toUpperCase();
}

export function Monogram({
  name,
  size = "md",
  tip,
  src,
}: {
  name: string;
  size?: "sm" | "md" | "lg";
  /** The member's avatar photo; initials are shown when there is none. */
  src?: string | null;
  /** Shows the name in a small tooltip on hover (the name is also in the text nearby). */
  tip?: string;
}) {
  return (
    <span
      className={src ? `monogram monogram--${size} monogram--photo` : `monogram monogram--${size}`}
      aria-hidden="true"
      data-tip={tip}
    >
      {src ? <img src={src} alt="" loading="lazy" decoding="async" /> : initials(name)}
    </span>
  );
}

export function MembersPage({ result }: { result: Listing }) {
  const { t, path } = useI18n();
  return (
    <PublicLayout current="members">
      <div className="inner-meta">{t.members.meta}</div>
      <h1>{t.nav.members}</h1>
      {result.state === "unavailable" ? (
        <output className="inner-empty">
          <span aria-hidden="true">!</span>
          <p>{t.members.unavailable}</p>
        </output>
      ) : result.items.length === 0 ? (
        <output className="inner-empty">
          <span aria-hidden="true">○</span>
          <p>{t.members.empty}</p>
        </output>
      ) : (
        <ul className="people-grid">
          {result.items.map((member) => (
            <li key={member.id}>
              <a className="person-card" href={path(`/members/${encodeURIComponent(member.id)}`)}>
                <Monogram name={member.displayName} src={member.avatarUrl} />
                <span className="person-card__text">
                  <span className="person-card__name">{member.displayName}</span>
                  {member.title && <span className="person-card__title">{member.title}</span>}
                  {member.bio && <span className="person-card__bio">{member.bio}</span>}
                </span>
                <span className="person-card__arrow" aria-hidden="true">
                  →
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </PublicLayout>
  );
}

function Aside({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="profile-aside">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function MemberProfilePage({ member }: { member: Member }) {
  const { t, path, locale, format } = useI18n();
  const bioLang = member.bioLocale === "en" ? "en" : "zh-Hant";
  const hasBio = Boolean(member.bioHtml || member.bio);
  const contact = [
    member.publicEmail && { href: `mailto:${member.publicEmail}`, label: member.publicEmail },
    member.secondaryEmail && {
      href: `mailto:${member.secondaryEmail}`,
      label: member.secondaryEmail,
    },
    member.websiteUrl && { href: member.websiteUrl, label: t.members.website, external: true },
  ].filter(Boolean) as { href: string; label: string; external?: boolean }[];
  return (
    <PublicLayout current="members">
      <a className="public-detail__back" href={path("/members")}>
        {t.members.back}
      </a>
      <header className="profile-head">
        {member.portraitUrl ? (
          <img className="profile-portrait" src={member.portraitUrl} alt={member.displayName} />
        ) : (
          <Monogram name={member.displayName} size="lg" src={member.avatarUrl} />
        )}
        <div className="profile-head__text">
          <p className="inner-meta">{t.members.detailMeta}</p>
          <h1>{member.displayName}</h1>
          {member.title && <p className="profile-head__title">{member.title}</p>}
          {contact.length > 0 && (
            <ul className="profile-contact">
              {contact.map((entry) => (
                <li key={entry.href}>
                  <a href={entry.href} {...(entry.external ? { rel: "noopener noreferrer" } : {})}>
                    {entry.label}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </header>

      <div className="profile-layout">
        <div className="profile-main">
          {member.bioLocale !== locale && hasBio && (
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
            member.bio && (
              <div lang={bioLang} className="public-detail__body profile-bio">
                {bodyParagraphs(member.bio).map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
              </div>
            )
          )}

          {member.publications.length > 0 && (
            <section className="profile-works" aria-labelledby="member-publications-title">
              <h2 id="member-publications-title">
                {t.members.publications}
                <span>{member.publications.length}</span>
              </h2>
              <ol>
                {member.publications.map((publication) => (
                  <li key={publication.id}>
                    <span className="profile-works__year">{publication.year}</span>
                    <span>
                      <a
                        href={path(
                          `/publications#publication-${encodeURIComponent(publication.id)}`,
                        )}
                      >
                        {publication.title}
                      </a>
                      {publication.venue && <small>{publication.venue}</small>}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {member.posts.length > 0 && (
            <section className="profile-works" aria-labelledby="member-posts-title">
              <h2 id="member-posts-title">
                {t.members.posts}
                <span>{member.posts.length}</span>
              </h2>
              <ol>
                {member.posts.map((post) => (
                  <li key={post.id}>
                    <span className="profile-works__year" aria-hidden="true">
                      →
                    </span>
                    <a href={path(`/blogs/${encodeURIComponent(post.slug)}`)}>{post.title}</a>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>

        {(member.researchInterests || member.office) && (
          <aside className="profile-side">
            {member.researchInterests && (
              <Aside title={t.members.interests}>
                <p>{member.researchInterests}</p>
              </Aside>
            )}
            {member.office && (
              <Aside title={t.members.contact}>
                <p>{member.office}</p>
              </Aside>
            )}
          </aside>
        )}
      </div>
    </PublicLayout>
  );
}
