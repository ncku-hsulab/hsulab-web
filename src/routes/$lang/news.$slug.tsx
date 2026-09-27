import { createFileRoute } from "@tanstack/react-router";
import { useI18n } from "../../i18n/use-i18n";
import { PostDetailPage } from "../../posts/post-pages";
import { loadPost, postHead } from "../../posts/post-route";
import { PublicLayout } from "../../public-layout";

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
