import { createFileRoute } from "@tanstack/react-router";
import { PostListPage } from "@/features/content/public/post-pages";
import {
  filtersOf,
  loadPostList,
  postListHead,
  postListSearch,
} from "@/features/content/public/post-route";

export const Route = createFileRoute("/$lang/blogs/")({
  validateSearch: postListSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ params, deps }) => loadPostList("blog", params.lang, deps),
  head: ({ params, match }) =>
    postListHead("blog", params.lang, postListSearch.parse(match.search)),
  component: () => (
    <PostListPage
      kind="blog"
      result={Route.useLoaderData()}
      filters={filtersOf(Route.useSearch())}
    />
  ),
});
