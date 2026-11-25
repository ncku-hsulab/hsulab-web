import { createFileRoute, notFound } from "@tanstack/react-router";
import { getPublication } from "@/features/publications/server/public-publications.functions";
import { OutputPage } from "@/features/publications/pages/output-page";
import { scholarlyArticles } from "@/features/publications/lib/structured-data";
import { detailDescription } from "@/features/content/server/public-detail.functions";
import { langOf } from "@/features/content/lib/post-route";
import { jsonLd } from "@/features/site/lib/structured-data";
import { messages } from "@/lib/i18n/messages";

export const Route = createFileRoute("/$lang/publications_/$id")({
  loader: async ({ params }) => {
    const result = await getPublication({ data: { id: params.id, locale: langOf(params.lang) } });
    if (result.state === "not-found") throw notFound();
    if (result.state === "unavailable") throw new Error("Public output unavailable");
    return result;
  },
  head: ({ params, loaderData }) => {
    const locale = langOf(params.lang);
    const t = messages[locale];
    const output = loaderData?.output;
    if (!output)
      return {
        meta: [{ title: `${t.nav.publications} — HsuLab` }, { name: "robots", content: "noindex" }],
      };
    const title = `${output.title} — HsuLab`;
    const description = detailDescription(
      output.title,
      output.summary || [output.venue, output.year].filter(Boolean).join(", "),
    );
    const canonical = loaderData?.origin
      ? `${loaderData.origin}/${locale}/publications/${encodeURIComponent(output.id)}`
      : null;
    const article = loaderData?.origin
      ? scholarlyArticles([output], loaderData.origin, locale)
      : null;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "article" },
        ...(canonical ? [{ property: "og:url", content: canonical }] : []),
      ],
      links: canonical ? [{ rel: "canonical", href: canonical }] : [],
      scripts: article ? [{ type: "application/ld+json", children: jsonLd(article) }] : [],
    };
  },
  notFoundComponent: () => <OutputPage output={null} />,
  component: () => <OutputPage output={Route.useLoaderData().output} />,
});
