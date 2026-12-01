import { createFileRoute } from "@tanstack/react-router";
import { PostDetailPage } from "@/features/content/pages/post-detail-page";
import { loadPost, postHead } from "@/features/content/lib/post-route";
import { PublicContentError } from "@/features/content/components/public-content-error";
import { cacheControl } from "@/lib/cache-control";

export const Route = createFileRoute("/$lang/news/$slug")({
  staleTime: 0,
  gcTime: 0,
  // The same HTML for everyone: the edit pencil is asked for after hydration.
  headers: ({ loaderData }) => ({
    "Cache-Control": loaderData ? cacheControl.publicPage : cacheControl.privatePage,
  }),
  loader: ({ params }) => loadPost("news", params.lang, params.slug),
  head: ({ params, loaderData }) => postHead("news", params.lang, loaderData),
  errorComponent: ({ reset }) => <PublicContentError reset={reset} kind="news" />,
  component: () => <PostDetailPage kind="news" post={Route.useLoaderData()} />,
});
