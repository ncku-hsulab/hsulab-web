import { useI18n } from "@/lib/i18n/use-i18n";
import type { getMembers } from "@/features/members/server/public-members.functions";
import { PublicLayout } from "@/features/site/components/public-layout";
import { Monogram } from "@/features/members/components/monogram";

type Listing = Awaited<ReturnType<typeof getMembers>>;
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
