import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { memberShareDescription } from "@/features/members/lib/share-description";
import { MemberProfilePage } from "@/features/members/pages/member-profile-page";
import { getPublicMember } from "@/features/members/server/public-members.functions";
import { PublicLayout } from "@/features/site/components/public-layout";
import { messages } from "@/lib/i18n/messages";
import { useI18n } from "@/lib/i18n/use-i18n";
import { langOf } from "@/features/content/lib/post-route";
import { jsonLd } from "@/features/site/lib/structured-data";
import { shareMeta } from "@/features/site/lib/share-meta";

export const Route = createFileRoute("/$lang/members/$slug")({
  loader: async ({ params }) => {
    const result = await getPublicMember({
      data: { id: params.slug, locale: langOf(params.lang) },
    });
    if (result.state === "not-found") throw notFound();
    if (result.state === "unavailable") throw new Error("Public member unavailable");
    // An earlier address or the id: one permanent redirect to the current one.
    if (result.member.redirect || result.member.slug !== params.slug)
      throw redirect({
        to: "/$lang/members/$slug",
        params: { lang: langOf(params.lang), slug: result.member.slug },
        statusCode: 301,
      });
    return result.member;
  },
  head: ({ loaderData, params }) => {
    const locale = langOf(params.lang);
    const t = messages[locale];
    const member = loaderData;
    const title = member ? `${member.displayName} — HsuLab` : `${t.nav.members} — HsuLab`;
    const description = member
      ? memberShareDescription(locale, {
          ...member,
          paperCount: member.publications.filter(
            (output) => output.type === "JOURNAL_ARTICLE" || output.type === "CONFERENCE_PAPER",
          ).length,
        })
      : t.members.unavailable;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        ...shareMeta({
          title,
          description,
          type: "profile",
          image: member?.shareImage,
          // A portrait or avatar suits the small card better than a cropped wide banner.
          card: "summary",
        }),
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
