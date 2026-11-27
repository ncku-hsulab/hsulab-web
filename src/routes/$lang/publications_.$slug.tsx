import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { getPublication } from "@/features/publications/server/public-publications.functions";
import { OutputPage } from "@/features/publications/pages/output-page";
import { scholarlyArticles } from "@/features/publications/lib/structured-data";
import { publicationDescription } from "@/features/publications/lib/scholar-meta";
import { ScholarMetaTags } from "@/features/publications/components/scholar-meta-tags";
import { langOf } from "@/features/content/lib/post-route";
import { jsonLd } from "@/features/site/lib/structured-data";
import { messages } from "@/lib/i18n/messages";
import { shareMeta } from "@/features/site/lib/share-meta";

export const Route = createFileRoute("/$lang/publications_/$slug")({
  loader: async ({ params }) => {
    const result = await getPublication({
      data: { id: params.slug, locale: langOf(params.lang) },
    });
    if (result.state === "not-found") throw notFound();
    if (result.state === "unavailable") throw new Error("Public output unavailable");
    // An earlier address or the id: one permanent redirect to the current one.
    if (result.output.redirect || result.output.slug !== params.slug)
      throw redirect({
        to: "/$lang/publications/$slug",
        params: { lang: langOf(params.lang), slug: result.output.slug },
        statusCode: 301,
      });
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
    const description = publicationDescription(output);
    const canonical = canonicalOf(loaderData.origin, locale, output.slug);
    const article = loaderData?.origin
      ? scholarlyArticles([output], loaderData.origin, locale)
      : null;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        ...shareMeta({ title, description, type: "article" }),
        ...(canonical ? [{ property: "og:url", content: canonical }] : []),
      ],
      links: canonical ? [{ rel: "canonical", href: canonical }] : [],
      scripts: article ? [{ type: "application/ld+json", children: jsonLd(article) }] : [],
    };
  },
  notFoundComponent: () => <OutputPage output={null} />,
  component: PublicationRoute,
});

function canonicalOf(origin: string | null, locale: string, slug: string) {
  return origin ? `${origin}/${locale}/publications/${slug}` : null;
}

function PublicationRoute() {
  const { output, origin } = Route.useLoaderData();
  const { lang } = Route.useParams();
  return (
    <>
      <ScholarMetaTags
        output={output}
        canonicalUrl={canonicalOf(origin, langOf(lang), output.slug)}
      />
      <OutputPage output={output} />
    </>
  );
}
