import { useLocation, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { StatusScreen } from "@/app/components/status-screen";
import { useI18n } from "@/lib/i18n/use-i18n";
import { sections, type Kind } from "@/features/content/lib/post-view";

/**
 * A public post or page that failed to load: the shared status screen (as ErrorScreen), in
 * the page's language, with a retry and a way back to the list it came from.
 */
export function PublicContentError({
  reset,
  kind,
}: Pick<ErrorComponentProps, "reset"> & { kind: Kind | "page" }) {
  const router = useRouter();
  const { pathname } = useLocation();
  const { t, format, path } = useI18n();
  const post = kind !== "page";
  return (
    <StatusScreen
      code="500"
      title={post ? t.posts.errorTitle : t.pages.errorTitle}
      description={post ? t.posts.errorDescription : t.pages.unavailable}
      detail={`ERR_LOAD · ${pathname}`}
      home={{ href: path("/"), label: t.site.homeLabel }}
      actions={[
        {
          label: t.posts.retry,
          primary: true,
          onClick: () => {
            reset();
            void router.invalidate();
          },
        },
        post
          ? {
              label: format(t.posts.backToList, {
                section: kind === "blog" ? t.nav.blogs : t.nav.news,
              }),
              href: path(sections[kind]),
            }
          : { label: t.pages.home, href: path("/") },
      ]}
    />
  );
}
