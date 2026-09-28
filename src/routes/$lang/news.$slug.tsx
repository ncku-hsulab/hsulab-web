import { createFileRoute } from "@tanstack/react-router";
import { useI18n } from "@/shared/i18n/use-i18n";
import { PostDetailPage } from "@/features/content/public/post-pages";
import { loadPost, postHead } from "@/features/content/public/post-route";
import { PublicLayout } from "@/features/site/public-layout";

export const Route = createFileRoute("/$lang/news/$slug")({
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
