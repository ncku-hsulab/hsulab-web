import { createFileRoute } from "@tanstack/react-router";
import { getMembers } from "@/features/members/server/public-members.functions";
import { MembersPage } from "@/features/members/public/member-pages";
import { messages } from "@/shared/i18n/messages";
import { langOf } from "@/features/content/public/post-route";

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
  component: () => <MembersPage result={Route.useLoaderData()} />,
});
