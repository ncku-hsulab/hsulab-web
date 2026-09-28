import { createFileRoute, notFound } from "@tanstack/react-router";
import { detailDescription } from "@/features/content/server/public-detail.functions";
import { MemberProfilePage } from "@/features/members/pages/member-profile-page";
import { getPublicMember } from "@/features/members/server/public-members.functions";
import { PublicLayout } from "@/features/site/components/public-layout";
import { messages } from "@/lib/i18n/messages";
import { useI18n } from "@/lib/i18n/use-i18n";
import { langOf } from "@/features/content/lib/post-route";
import { jsonLd } from "@/features/site/lib/structured-data";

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
      links: member?.canonicalUrl ? [{ rel: "canonical", href: member.canonicalUrl }] : [],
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
  component: () => <MemberProfilePage member={Route.useLoaderData()} />,
});

function MemberError() {
  const { t } = useI18n();
  return (
    <PublicLayout current="members">
      <output>{t.members.unavailable}</output>
    </PublicLayout>
  );
}
