import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { getPublicSearch } from "@/features/search/server/public-search.functions";
import { messages } from "@/lib/i18n/messages";
import { langOf } from "@/features/content/lib/post-route";
import { SearchPage } from "@/features/search/pages/search-page";

// Optional parameters keep `/zh/search` free of a normalising redirect.
const searchParams = z.object({
  q: z.string().trim().max(80).optional().catch(undefined),
  type: z.enum(["all", "news", "blog", "publication", "page"]).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(100).optional().catch(undefined),
});

export const Route = createFileRoute("/$lang/search")({
  validateSearch: searchParams,
  loaderDeps: ({ search }) => search,
  loader: ({ deps, params }) =>
    getPublicSearch({
      data: {
        locale: langOf(params.lang),
        q: deps.q ?? "",
        type: deps.type ?? "all",
        page: deps.page ?? 1,
      },
    }),
  head: ({ params }) => {
    const t = messages[langOf(params.lang)];
    return {
      meta: [
        { title: `${t.search.title} — HsuLab` },
        { name: "description", content: t.meta.searchDescription },
        { name: "robots", content: "noindex, follow" },
      ],
    };
  },
  component: Search,
});

function Search() {
  const search = Route.useSearch();
  return (
    <SearchPage
      result={Route.useLoaderData()}
      q={search.q ?? ""}
      type={search.type ?? "all"}
      page={search.page ?? 1}
    />
  );
}
