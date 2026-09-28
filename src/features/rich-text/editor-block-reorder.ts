import type { Editor } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";

/**
 * Notion-style block reordering on top of Tiptap's drag handle: while a top-level block is
 * dragged, the other blocks slide apart to show where it will land, and on drop the block
 * moves in one transaction with a FLIP settle animation. Multi-block drags fall back to
 * ProseMirror's default drop.
 */
function createBlockReorder(editor: Editor) {
  const view = editor.view;
  const content = view.dom as HTMLElement;
  const host = content.parentElement ?? content;
  const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let session: {
    index: number;
    rects: DOMRect[];
    gap: number;
    target: number;
  } | null = null;

  const blocks = () => Array.from(content.children) as HTMLElement[];

  function reset() {
    for (const element of blocks()) {
      element.style.transform = "";
      element.style.opacity = "";
      element.style.transition = "";
    }
    content.classList.remove("is-reordering");
    session = null;
  }

  function start() {
    // The handle selects the dragged block(s) during its own dragstart; read it afterwards.
    setTimeout(() => {
      const { from, to } = view.state.selection;
      const $from = view.state.doc.resolve(from);
      const index = $from.index(0);
      const node = view.state.doc.maybeChild(index);
      if (!node || $from.depth > 1 || from + node.nodeSize < to - 1) return;
      const elements = blocks();
      const rects = elements.map((element) => element.getBoundingClientRect());
      const own = rects[index];
      const next = rects[index + 1];
      if (!own) return;
      session = {
        index,
        rects,
        gap: next ? next.top - own.top : own.height,
        target: index,
      };
      content.classList.add("is-reordering");
      const dragged = elements[index];
      if (dragged) dragged.style.opacity = "0.35";
    }, 0);
  }

  function targetFor(y: number) {
    if (!session) return 0;
    let target = 0;
    session.rects.forEach((rect, index) => {
      if (index === session!.index) return;
      if (y > rect.top + rect.height / 2) target += 1;
    });
    return target;
  }

  function layout(target: number) {
    if (!session) return;
    const { index, gap } = session;
    const animate = !reduced();
    blocks().forEach((element, position) => {
      if (position === index) return;
      let shift = 0;
      if (index < target && position > index && position <= target) shift = -gap;
      if (index > target && position >= target && position < index) shift = gap;
      element.style.transition = animate ? "transform 200ms cubic-bezier(0.22, 1, 0.36, 1)" : "";
      element.style.transform = shift ? `translateY(${shift}px)` : "";
    });
    session.target = target;
  }

  function onDragOver(event: DragEvent) {
    if (!session) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    const target = targetFor(event.clientY);
    if (target !== session.target) layout(target);
  }

  function onDrop(event: DragEvent) {
    if (!session) return;
    event.preventDefault();
    event.stopPropagation();
    const { index, target } = session;
    const before = new Map(blocks().map((element) => [element, element.getBoundingClientRect()]));
    const draggedRect = blocks()[index]?.getBoundingClientRect();
    reset();
    view.dragging = null;
    if (target === index) return;
    const doc = view.state.doc;
    const node = doc.child(index);
    let from = 0;
    for (let i = 0; i < index; i++) from += doc.child(i).nodeSize;
    const tr = view.state.tr.delete(from, from + node.nodeSize);
    let insertAt = 0;
    for (let i = 0; i < target; i++) insertAt += tr.doc.child(i).nodeSize;
    tr.insert(insertAt, node);
    tr.setSelection(TextSelection.near(tr.doc.resolve(insertAt + 1)));
    view.dispatch(tr.scrollIntoView());
    view.focus();
    if (reduced()) return;
    // FLIP: animate every block from where it was drawn to where it now sits.
    blocks().forEach((element, position) => {
      const previous = position === target ? draggedRect : before.get(element);
      if (!previous) return;
      const delta = previous.top - element.getBoundingClientRect().top;
      if (Math.abs(delta) < 1) return;
      element.animate([{ transform: `translateY(${delta}px)` }, { transform: "translateY(0)" }], {
        duration: 240,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      });
    });
  }

  function onDragEnd() {
    if (session) reset();
  }

  // Capture on the wrapper so ProseMirror's own dragover/drop (drop cursor, slice drop)
  // do not run for reorders handled here.
  host.addEventListener("dragover", onDragOver, true);
  host.addEventListener("drop", onDrop, true);
  document.addEventListener("dragend", onDragEnd);
  return {
    start,
    destroy() {
      host.removeEventListener("dragover", onDragOver, true);
      host.removeEventListener("drop", onDrop, true);
      document.removeEventListener("dragend", onDragEnd);
      reset();
    },
  };
}

export function attachBlockReorder(editor: Editor) {
  let attached: ReturnType<typeof createBlockReorder> | null = null;
  const attach = () => {
    attached ??= createBlockReorder(editor);
  };

  if (editor.isInitialized) attach();
  else editor.on("create", attach);

  return {
    start: () => attached?.start(),
    destroy() {
      editor.off("create", attach);
      attached?.destroy();
    },
  };
}
