import { createFileRoute } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n/use-i18n";
import { PostDetailPage } from "@/features/content/pages/post-detail-page";
import { loadPost, postHead } from "@/features/content/lib/post-route";
import { PublicLayout } from "@/features/site/components/public-layout";

export const Route = createFileRoute("/$lang/news/$slug")({
  staleTime: 0,
  gcTime: 0,
  headers: () => ({ "Cache-Control": "private, no-store" }),
  loader: ({ params }) => loadPost("news", params.lang, params.slug),
  head: ({ params, loaderData }) => postHead("news", params.lang, loaderData),
  errorComponent: PostError,
  component: () => <PostDetailPage kind="news" post={Route.useLoaderData()} />,
});

function PostError() {
  const { t } = useI18n();
  return (
    <PublicLayout current="news">
      <output>{t.posts.unavailable}</output>
    </PublicLayout>
  );
}
