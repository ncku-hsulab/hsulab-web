import { createFileRoute } from "@tanstack/react-router";
import { PostListPage } from "@/features/content/pages/post-list-page";
import {
  filtersOf,
  loadPostList,
  postListHead,
  postListSearch,
} from "@/features/content/lib/post-route";

export const Route = createFileRoute("/$lang/news/")({
  validateSearch: postListSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ params, deps }) => loadPostList("news", params.lang, deps),
  head: ({ params, match }) =>
    postListHead("news", params.lang, postListSearch.parse(match.search)),
  component: () => (
    <PostListPage
      kind="news"
      result={Route.useLoaderData()}
      filters={filtersOf(Route.useSearch())}
    />
  ),
});
