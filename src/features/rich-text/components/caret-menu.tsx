import type { Editor } from "@tiptap/react";
import { useLayoutEffect, useState, type ComponentProps, type RefObject } from "react";
import {
  editingArea,
  slashPosition,
  trackEditorViewport,
} from "@/features/rich-text/lib/editor-viewport";
import { InsertMenu } from "./insert-menu";

export function CaretMenu({
  editor,
  position,
  dock,
  ...props
}: ComponentProps<typeof InsertMenu> & {
  editor: Editor;
  position: number;
  dock: RefObject<HTMLDivElement | null>;
}) {
  const [style, setStyle] = useState<ReturnType<typeof slashPosition>>(null);
  useLayoutEffect(
    () =>
      trackEditorViewport(editor.view.dom, () => {
        if (editor.isDestroyed || position > editor.state.doc.content.size) return;
        const next = slashPosition(
          editor.view.coordsAtPos(position),
          editingArea(dock.current),
          window.innerHeight,
        );
        setStyle(next);
      }),
    [editor, position, dock],
  );
  return style ? <InsertMenu {...props} className="fixed" style={style} /> : null;
}
