import { createFileRoute } from "@tanstack/react-router";
import { getMembers } from "../public-content.functions";
import { PublicLayout } from "../public-layout";

export const Route = createFileRoute("/members")({
  loader: () => getMembers(),
  head: () => ({
    meta: [
      { title: "成員 — HsuLab" },
      { name: "description", content: "HsuLab 公開展示的實驗室成員。" },
      { property: "og:title", content: "成員 — HsuLab" },
      { property: "og:description", content: "HsuLab 公開展示的實驗室成員。" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: Members,
});

function Members() {
  const result = Route.useLoaderData();
  return (
    <PublicLayout current="members">
      <div className="inner-meta">MEMBERS / HSULAB</div>
      <h1>成員</h1>
      {result.state === "unavailable" ? (
        <output className="inner-empty">
          <span aria-hidden="true">!</span>
          <p>成員資料暫時無法讀取，請稍後再試。</p>
        </output>
      ) : result.items.length === 0 ? (
        <output className="inner-empty">
          <span aria-hidden="true">○</span>
          <p>公開成員資料尚未上架</p>
        </output>
      ) : (
        <ul className="public-content-list">
          {result.items.map((member) => (
            <li key={member.id}>
              <h2>
                <a href={`/members/${encodeURIComponent(member.id)}`}>{member.displayName}</a>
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
