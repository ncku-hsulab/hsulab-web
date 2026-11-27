import { memberPagePath } from "@/features/members/lib/member-links";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { useI18n } from "@/lib/i18n/use-i18n";
import type { getMembers } from "@/features/members/server/public-members.functions";
import { PublicLayout } from "@/features/site/components/public-layout";
import { Photo } from "@/features/members/components/photo";

type Listing = Awaited<ReturnType<typeof getMembers>>;
type Featured = Listing["featured"][number];
type Card = Listing["groups"][number]["items"][number];

const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

/**
 * Featured people (e.g. the professor), set like a journal's opening page: portrait, name,
 * a short summary, interests and one contact line. Everything else is on the profile.
 */
function Lead({ person, index }: { person: Featured; index: number }) {
  const { t, path } = useI18n();
  const href = path(memberPagePath(person.slug));
  const contact = [
    person.publicEmail && (
      <a key="email" href={`mailto:${person.publicEmail}`}>
        {person.publicEmail}
      </a>
    ),
    person.office && <span key="office">{person.office}</span>,
    person.websiteUrl && (
      <a key="web" href={person.websiteUrl} rel="noopener noreferrer">
        {hostOf(person.websiteUrl)}
      </a>
    ),
  ].filter(Boolean);
  return (
    <article className="lead" style={{ "--i": index } as React.CSSProperties}>
      <a className="lead__photo" href={href} tabIndex={-1} aria-hidden="true">
        {/* A soft halo: the person's own photo, heavily blurred behind the portrait. */}
        {(person.portraitUrl ?? person.avatarUrl) && (
          <img
            className="lead__halo"
            src={person.portraitUrl ?? person.avatarUrl ?? undefined}
            alt=""
            decoding="async"
          />
        )}
        <Photo src={person.portraitUrl ?? person.avatarUrl} className="photo--portrait" />
      </a>
      <header className="lead__head">
        {person.title && <p className="lead__role">{person.title}</p>}
        <h2 className="lead__name">
          <a href={href}>{person.displayName}</a>
        </h2>
        {person.altName && <p className="lead__alt">{person.altName}</p>}
      </header>
      <div className="lead__body">
        {person.bio && <p className="lead__bio">{person.bio}</p>}
        {person.interests.length > 0 && (
          <p className="lead__interests">
            <span className="sr-only">{t.members.interests}：</span>
            {person.interests.join(" / ")}
          </p>
        )}
        {contact.length > 0 && (
          <p className="lead__contact">
            {contact.map((item) => (
              <span key={(item as React.ReactElement).key}>{item}</span>
            ))}
          </p>
        )}
        <a className="lead__more" href={href}>
          {t.members.fullProfile}
          <ArrowRight aria-hidden />
        </a>
      </div>
    </article>
  );
}

function RosterRow({ member }: { member: Card }) {
  const { t, path, format } = useI18n();
  const about = [member.title, member.interests.join(" / ")].filter(Boolean).join(" · ");
  const outputs =
    member.outputCount === 1
      ? t.members.output
      : format(t.members.outputs, { n: member.outputCount });
  return (
    <li>
      <a className="roster__row" href={path(memberPagePath(member.slug))}>
        <Photo src={member.portraitUrl ?? member.avatarUrl} className="roster__photo" />
        <span className="roster__who">
          <span className="roster__name">{member.displayName}</span>
          {member.altName && <span className="roster__alt">{member.altName}</span>}
          {about && <span className="roster__about">{about}</span>}
          {member.latestOutput && (
            <span className="roster__works">
              <span className="roster__count">{outputs}</span>
              <span className="roster__latest">
                <span className="sr-only">{t.members.latest}: </span>
                {member.latestOutput.year} · {member.latestOutput.title}
              </span>
            </span>
          )}
        </span>
        <ArrowUpRight className="roster__go" aria-hidden />
      </a>
    </li>
  );
}

export function MembersPage({ result }: { result: Listing }) {
  const { t } = useI18n();
  const empty = result.featured.length === 0 && result.groups.length === 0;
  return (
    <PublicLayout current="members">
      <div className="inner-meta">{t.members.meta}</div>
      <h1>{t.nav.members}</h1>
      {result.state === "unavailable" ? (
        <output className="inner-empty">
          <span aria-hidden="true">!</span>
          <p>{t.members.unavailable}</p>
        </output>
      ) : empty ? (
        <output className="inner-empty">
          <span aria-hidden="true">○</span>
          <p>{t.members.empty}</p>
        </output>
      ) : (
        <div className="directory">
          {result.featured.length > 0 && (
            <section className="leads" aria-label={t.members.featured}>
              {result.featured.map((person, index) => (
                <Lead key={person.id} person={person} index={index} />
              ))}
            </section>
          )}
          <div className="roster-area">
            {result.groups.map((group) => {
              const id = `tier-${group.id ?? "others"}`;
              return (
                <section key={id} className="roster" aria-labelledby={id}>
                  <h2 id={id} className="roster__group">
                    <span>{group.name ?? t.members.others}</span>
                    {group.altName && <span className="roster__group-alt">{group.altName}</span>}
                  </h2>
                  <ul className="roster__list">
                    {group.items.map((member) => (
                      <RosterRow key={member.id} member={member} />
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </div>
      )}
    </PublicLayout>
  );
}
