import { createFileRoute } from "@tanstack/react-router";
import { useI18n } from "@/shared/i18n/use-i18n";
import { PostDetailPage } from "@/features/content/public/post-pages";
import { loadPost, postHead } from "@/features/content/public/post-route";
import { PublicLayout } from "@/features/site/public-layout";

export const Route = createFileRoute("/$lang/blogs/$slug")({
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
