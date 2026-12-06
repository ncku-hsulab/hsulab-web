import { useNavigate } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useRef } from "react";
import { scrollContentTo } from "@ncku-hsulab/ui/lib/scroll-root";
import { ContentEditorView } from "@/features/content/components/content-editor-view";
import { ContentList } from "@/features/content/components/content-list";
import { useContentStudio, type ContentKind } from "@/features/content/hooks/use-content-studio";
import { ViewTransition } from "@ncku-hsulab/ui/view-transition";

/** Blog, news or custom pages: the list, or the editor for one item. */
export function ContentStudioPage({
  kind,
  openId,
  create = false,
  result,
}: {
  kind: ContentKind;
  openId?: string;
  /** Open a new draft at once; the flag then leaves the URL so a reload shows the list. */
  create?: boolean;
  result: Parameters<typeof useContentStudio>[1];
}) {
  const studio = useContentStudio(kind, result);
  const opened = useRef(false);
  const navigate = useNavigate({ from: "/workspace/content" });
  useEffect(() => {
    if (opened.current) return;
    if (openId) {
      opened.current = true;
      void studio.actions.openItem(kind, openId);
    } else if (create && result.state === "ready") {
      opened.current = true;
      void studio.actions.newDraft();
      void navigate({
        search: (current) => ({ ...current, create: undefined }),
        replace: true,
        resetScroll: false,
      });
    }
  }, [openId, create, kind, result.state, studio.actions, navigate]);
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
