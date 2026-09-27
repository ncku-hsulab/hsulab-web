import { createFileRoute, notFound } from "@tanstack/react-router";
import { messages } from "../../i18n/messages";
import { langOf } from "../../posts/post-route";
import { SeriesPage } from "../../posts/series-pages";
import postsCss from "../../posts/posts.css?url";
import { getPublicSeries } from "../../public-posts.functions";
import { jsonLd } from "../../structured-data";

export const Route = createFileRoute("/$lang/blogs/series/$slug")({
  loader: async ({ params }) => {
    const result = await getPublicSeries({
      data: { slug: params.slug, locale: langOf(params.lang) },
    });
    if (result.state === "not-found") throw notFound();
    if (result.state === "unavailable") throw new Error("Public series unavailable");
    return result.series;
  },
  head: ({ params, loaderData: series }) => {
    const t = messages[langOf(params.lang)];
    const title = series ? `${series.title} — HsuLab` : `${t.posts.seriesIndex} — HsuLab`;
    const description = series?.description || t.posts.seriesDescription;
    const canonical =
      series?.origin &&
      `${series.origin}/${params.lang}/blogs/series/${encodeURIComponent(series.slug)}`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        ...(canonical ? [{ property: "og:url", content: canonical }] : []),
      ],
      links: [
        { rel: "stylesheet", href: postsCss },
        ...(canonical ? [{ rel: "canonical", href: canonical }] : []),
      ],
      scripts:
        series && series.origin
          ? [
              {
                type: "application/ld+json",
                children: jsonLd({
                  "@context": "https://schema.org",
                  "@type": "ItemList",
                  name: series.title,
                  itemListOrder: "https://schema.org/ItemListOrderAscending",
                  itemListElement: series.posts.map((post, index) => ({
                    "@type": "ListItem",
                    position: index + 1,
                    url: `${series.origin}/${params.lang}/${post.kind === "news" ? "news" : "blogs"}/${encodeURIComponent(post.slug)}`,
                    name: post.title,
                  })),
                }),
              },
            ]
          : [],
    };
  },
  component: () => <SeriesPage series={Route.useLoaderData()} />,
});
