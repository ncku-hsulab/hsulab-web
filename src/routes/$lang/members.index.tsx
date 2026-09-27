import { createFileRoute } from "@tanstack/react-router";
import { getMembers } from "../../public-content.functions";
import { PublicLayout } from "../../public-layout";
import { messages } from "../../i18n/messages";
import { useI18n } from "../../i18n/use-i18n";
import { langOf } from "../../posts/post-route";

export const Route = createFileRoute("/$lang/members/")({
  loader: ({ params }) => getMembers({ data: { locale: langOf(params.lang) } }),
  head: ({ params }) => {
    const t = messages[langOf(params.lang)];
    const title = `${t.nav.members} — HsuLab`;
    return {
      meta: [
        { title },
        { name: "description", content: t.meta.membersDescription },
        { property: "og:title", content: title },
        { property: "og:description", content: t.meta.membersDescription },
        { property: "og:type", content: "website" },
      ],
    };
  },
  component: Members,
});

function Members() {
  const result = Route.useLoaderData();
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
        <ul className="public-content-list">
          {result.items.map((member) => (
            <li key={member.id}>
              <h2>
                <a href={path(`/members/${encodeURIComponent(member.id)}`)}>{member.displayName}</a>
              </h2>
              {member.title && <p>{member.title}</p>}
              {member.bio && <p>{member.bio}</p>}
            </li>
          ))}
        </ul>
      )}
    </PublicLayout>
  );
}
