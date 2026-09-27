import { createFileRoute } from "@tanstack/react-router";
import { useI18n } from "../../i18n/use-i18n";
import { PostDetailPage } from "../../posts/post-pages";
import { loadPost, postHead } from "../../posts/post-route";
import { PublicLayout } from "../../public-layout";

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
