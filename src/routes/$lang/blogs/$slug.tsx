import { createFileRoute } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n/use-i18n";
import { PostDetailPage } from "@/features/content/pages/post-detail-page";
import { loadPost, postHead } from "@/features/content/lib/post-route";
import { PublicLayout } from "@/features/site/components/public-layout";

export const Route = createFileRoute("/$lang/blogs/$slug")({
  staleTime: 0,
  gcTime: 0,
  headers: () => ({ "Cache-Control": "private, no-store" }),
  loader: ({ params }) => loadPost("blog", params.lang, params.slug),
  head: ({ params, loaderData }) => postHead("blog", params.lang, loaderData),
  errorComponent: PostError,
  component: () => <PostDetailPage kind="blog" post={Route.useLoaderData()} />,
});

function PostError() {
  const { t } = useI18n();
  return (
    <PublicLayout current="blogs">
      <output>{t.posts.unavailable}</output>
    </PublicLayout>
  );
}
