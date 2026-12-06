import { useLayoutEffect } from "react";
import { scrollContentTo } from "@ncku-hsulab/ui/lib/scroll-root";
import { ViewTransition } from "@ncku-hsulab/ui/view-transition";
import { ContentEditorView } from "@/features/content/components/content-editor-view";
import { ContentList } from "@/features/content/components/content-list";
import { useContentStudio, type ContentKind } from "@/features/content/hooks/use-content-studio";

/**
 * Blog, news or custom pages: the list, or the editor for one item (`?id=`, or `?create=true`
 * for a new draft). Opening the editor is a navigation a level deeper, so it slides in and the
 * browser's Back returns to the list.
 */
export function ContentStudioPage({
  kind,
  openId,
  create = false,
  result,
}: {
  kind: ContentKind;
  openId?: string;
  create?: boolean;
  result: Parameters<typeof useContentStudio>[1];
}) {
  const studio = useContentStudio(kind, result, { id: openId, create });
  const editing = studio.mode !== "list";
  // The editor opens at its top; the list puts itself back where it was (content-list.tsx).
  useLayoutEffect(() => {
    if (editing) scrollContentTo(0);
  }, [editing]);
  return (
    <ViewTransition viewKey={editing ? "editor" : "list"} depth={editing ? 1 : 0}>
      {editing ? <ContentEditorView studio={studio} /> : <ContentList studio={studio} />}
    </ViewTransition>
  );
}
