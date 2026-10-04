import { useEffect, useRef } from "react";
import { ContentEditorView } from "@/features/content/components/content-editor-view";
import { ContentList } from "@/features/content/components/content-list";
import { useContentStudio, type ContentKind } from "@/features/content/hooks/use-content-studio";
import { ViewTransition } from "@/features/workspace/components/view-transition";

/** Blog, news or custom pages: the list, or the editor for one item. */
export function ContentStudioPage({
  kind,
  openId,
  result,
}: {
  kind: ContentKind;
  openId?: string;
  result: Parameters<typeof useContentStudio>[1];
}) {
  const studio = useContentStudio(kind, result);
  const opened = useRef(false);
  useEffect(() => {
    if (!openId || opened.current) return;
    opened.current = true;
    void studio.actions.openItem(kind, openId);
  }, [openId, kind, studio.actions]);
  const editing = studio.mode !== "list";
  return (
    <ViewTransition viewKey={editing ? "editor" : "list"} depth={editing ? 1 : 0}>
      {editing ? <ContentEditorView studio={studio} /> : <ContentList studio={studio} />}
    </ViewTransition>
  );
}
