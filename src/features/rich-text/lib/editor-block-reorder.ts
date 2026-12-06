import type { Editor } from "@tiptap/react";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { SCROLL_ROOT_ID } from "@ncku-hsulab/ui/lib/scroll-root";

const ease = "cubic-bezier(0.22, 1, 0.36, 1)";
/** Pointer travel before a press on the handle becomes a drag. */
const slop = 5;
/** A still finger held this long on the handle lifts the block (touch). */
const holdMs = 280;
/** Distance from the scroller's edge where dragging scrolls, and its top speed. */
const edge = 72;
const maxSpeed = 18;

type Pending = {
  pointerId: number;
  pos: number;
  x: number;
  y: number;
  touch: boolean;
  timer: number;
  onTap: () => void;
};
type Session = {
  pointerId: number;
  index: number;
  rects: DOMRect[];
  gap: number;
  target: number;
  startY: number;
  startX: number;
  lastY: number;
  lastX: number;
  scroller: HTMLElement;
  scrollStart: number;
  ghost: HTMLElement;
  frame: number;
};

// Shifts and the hidden source are decorations: ProseMirror redraws blocks whose attributes
// change behind its back, so styling its DOM directly would not survive a frame.
const decorationKey = new PluginKey<DecorationSet>("blockReorder");
const decorationPlugin = () =>
  new Plugin<DecorationSet>({
    key: decorationKey,
    state: {
      init: () => DecorationSet.empty,
      apply: (tr, set) => tr.getMeta(decorationKey) ?? set.map(tr.mapping, tr.doc),
    },
    props: { decorations: (state) => decorationKey.getState(state) },
  });

const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

function scrollParent(element: HTMLElement): HTMLElement {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight)
      return node;
  }
  // The workspace scrolls its content area (#app-scroll), never the document.
  return (
    document.getElementById(SCROLL_ROOT_ID) ??
    (document.scrollingElement as HTMLElement | null) ??
    document.documentElement
  );
}

/**
 * Block reordering driven by pointer events, so mouse, pen and touch share one path. The
 * dragged block lifts into a floating copy under the pointer, the others slide apart live to
 * show where it will land, the page scrolls near the edges, Escape cancels, and on drop the
 * block moves in one transaction and settles into place.
 */
function createBlockReorder(editor: Editor) {
  const view = editor.view;
  const content = view.dom as HTMLElement;
  let pending: Pending | null = null;
  let session: Session | null = null;
  const listeners = new Set<(dragging: boolean) => void>();

  const topLevel = () => {
    const elements: HTMLElement[] = [];
    let offset = 0;
    view.state.doc.forEach((node) => {
      const dom = view.nodeDOM(offset);
      if (dom instanceof HTMLElement) elements.push(dom);
      offset += node.nodeSize;
    });
    return elements;
  };
  const plugin = decorationPlugin();
  editor.registerPlugin(plugin);
  const decorate = (decorations: DecorationSet, locked?: boolean) => {
    const tr = view.state.tr.setMeta(decorationKey, decorations).setMeta("addToHistory", false);
    if (locked !== undefined) tr.setMeta("lockDragHandle", locked);
    view.dispatch(tr);
  };

  function begin(event: PointerEvent | React.PointerEvent, pos: number, onTap: () => void) {
    if (session || pending || !editor.isEditable) return;
    // A copy left behind by an interrupted drag never outlives the next one.
    document.querySelectorAll(".editor-drag-ghost").forEach((ghost) => ghost.remove());
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const touch = event.pointerType !== "mouse";
    pending = {
      pointerId: event.pointerId,
      pos,
      x: event.clientX,
      y: event.clientY,
      touch,
      onTap,
      timer: touch ? window.setTimeout(() => lift(), holdMs) : 0,
    };
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey, true);
    // iOS can drop pointerup when the element under the finger is re-rendered; the touch
    // events still arrive. Leaving the page also ends a drag.
    window.addEventListener("touchend", onTouchEnd);
    window.addEventListener("touchcancel", onTouchCancel);
    window.addEventListener("blur", onLeave);
    document.addEventListener("visibilitychange", onLeave);
  }

  function lift() {
    if (!pending) return;
    const { pos, pointerId, x, y, touch } = pending;
    window.clearTimeout(pending.timer);
    pending = null;
    const $pos = view.state.doc.resolve(Math.min(pos, view.state.doc.content.size));
    const index = $pos.index(0);
    const elements = topLevel();
    const dragged = elements[index];
    if (!dragged) return stop();
    const rects = elements.map((element) => element.getBoundingClientRect());
    const own = rects[index]!;
    const next = rects[index + 1];
    const previous = rects[index - 1];
    const spacing = next ? next.top - own.bottom : previous ? own.top - previous.bottom : 0;
    const scroller = scrollParent(content);

    // The floating copy keeps the block's typography by living in a .rich-text wrapper.
    const ghost = document.createElement("div");
    ghost.className = "rich-text editor-drag-ghost";
    ghost.setAttribute("aria-hidden", "true");
    const copy = dragged.cloneNode(true) as HTMLElement;
    copy.style.margin = "0";
    ghost.append(copy);
    Object.assign(ghost.style, {
      left: `${own.left}px`,
      top: `${own.top}px`,
      width: `${own.width}px`,
    });
    document.body.append(ghost);
    requestAnimationFrame(() => ghost.classList.add("is-lifted"));

    // Route the rest of this pointer's events through the editor, which stays mounted even if
    // the grip that started the drag does not.
    try {
      content.setPointerCapture(pointerId);
    } catch {
      // The pointer may already be gone; the touch fallbacks still end the drag.
    }
    content.classList.add("is-reordering");
    document.documentElement.classList.add("is-block-dragging");
    if (touch) navigator.vibrate?.(8);
    session = {
      pointerId,
      index,
      rects,
      gap: own.height + Math.max(0, spacing),
      target: index,
      startX: x,
      startY: y,
      lastX: x,
      lastY: y,
      scroller,
      scrollStart: scroller.scrollTop,
      ghost,
      frame: requestAnimationFrame(tick),
    };
    apply(true);
    listeners.forEach((listener) => listener(true));
  }

  /** Where the block would land for a pointer at viewport y (start-of-drag coordinates). */
  function targetFor(y: number) {
    if (!session) return 0;
    const shifted = y + (session.scroller.scrollTop - session.scrollStart);
    let target = 0;
    session.rects.forEach((rect, index) => {
      if (index !== session!.index && shifted > rect.top + rect.height / 2) target += 1;
    });
    return target;
  }

  /** Open a gap at the target by shifting the blocks in between; hide the source. */
  function apply(lock?: boolean) {
    if (!session) return;
    const { index, gap, target } = session;
    const transition = reduced() ? "" : `transition: transform 220ms ${ease};`;
    const decorations: Decoration[] = [];
    let offset = 0;
    view.state.doc.forEach((node, _, position) => {
      const end = offset + node.nodeSize;
      if (position === index)
        decorations.push(Decoration.node(offset, end, { class: "is-drag-source" }));
      else {
        let shift = 0;
        if (index < target && position > index && position <= target) shift = -gap;
        if (index > target && position >= target && position < index) shift = gap;
        decorations.push(
          Decoration.node(offset, end, {
            style: `${transition}${shift ? `transform: translateY(${shift}px);` : ""}`,
          }),
        );
      }
      offset = end;
    });
    decorate(DecorationSet.create(view.state.doc, decorations), lock);
  }

  function place() {
    if (!session) return;
    const dx = (session.lastX - session.startX) * 0.15;
    const dy = session.lastY - session.startY;
    session.ghost.style.transform = `translate(${dx}px, ${dy}px)`;
    const target = targetFor(session.lastY);
    if (target === session.target) return;
    session.target = target;
    apply();
  }

  // Edge auto-scroll runs every frame while the pointer rests near an edge.
  function tick() {
    if (!session) return;
    const { scroller, lastY } = session;
    const box =
      scroller === document.scrollingElement || scroller === document.documentElement
        ? { top: 0, bottom: window.innerHeight }
        : scroller.getBoundingClientRect();
    const top = Math.max(box.top, 0) + edge;
    const bottom = Math.min(box.bottom, window.innerHeight) - edge;
    let speed = 0;
    if (lastY < top) speed = -maxSpeed * Math.min(1, (top - lastY) / edge);
    else if (lastY > bottom) speed = maxSpeed * Math.min(1, (lastY - bottom) / edge);
    if (speed) scroller.scrollTop += speed;
    place();
    session.frame = requestAnimationFrame(tick);
  }

  function onMove(event: PointerEvent) {
    if (pending && event.pointerId === pending.pointerId) {
      if (Math.hypot(event.clientX - pending.x, event.clientY - pending.y) < slop) return;
      pending.x = event.clientX;
      pending.y = event.clientY;
      lift();
    }
    if (!session || event.pointerId !== session.pointerId) return;
    event.preventDefault();
    session.lastX = event.clientX;
    session.lastY = event.clientY;
    place();
  }

  function onUp(event: PointerEvent) {
    if (pending && event.pointerId === pending.pointerId) {
      const { onTap } = pending;
      stop();
      onTap();
      return;
    }
    if (session && event.pointerId === session.pointerId) drop();
  }

  function onCancel(event: PointerEvent) {
    if (pending?.pointerId === event.pointerId) stop();
    else if (session?.pointerId === event.pointerId) cancel();
  }

  function onTouchEnd(event: TouchEvent) {
    // Only when no finger is left; pointerup normally gets there first.
    if (event.touches.length) return;
    if (session) drop();
    else if (pending) stop();
  }

  function onTouchCancel() {
    if (session) cancel();
    else stop();
  }

  function onLeave() {
    if (document.visibilityState === "visible" && document.hasFocus()) return;
    if (session) cancel();
    else stop();
  }

  function onKey(event: KeyboardEvent) {
    if (event.key !== "Escape" || (!session && !pending)) return;
    event.preventDefault();
    event.stopPropagation();
    if (session) cancel();
    else stop();
  }

  /** Fly the floating copy to `rect`, then remove it. */
  function settle(ghost: HTMLElement, rect: DOMRect | undefined) {
    if (!rect || reduced()) return ghost.remove();
    ghost.classList.remove("is-lifted");
    ghost.style.transition = `transform 240ms ${ease}, box-shadow 240ms ${ease}`;
    ghost.style.transform = `translate(${rect.left - parseFloat(ghost.style.left)}px, ${
      rect.top - parseFloat(ghost.style.top)
    }px)`;
    window.setTimeout(() => ghost.remove(), 250);
  }

  /** Keep block `index` hidden while the floating copy flies onto it, then show it. */
  function hideUntilSettled(index: number) {
    const doc = view.state.doc;
    if (index < 0 || index >= doc.childCount) return;
    let from = 0;
    for (let i = 0; i < index; i++) from += doc.child(i).nodeSize;
    decorate(
      DecorationSet.create(doc, [
        Decoration.node(from, from + doc.child(index).nodeSize, { class: "is-drag-source" }),
      ]),
    );
    window.setTimeout(() => !session && decorate(DecorationSet.empty), reduced() ? 0 : 240);
  }

  function cancel() {
    if (!session) return stop();
    const { index, ghost } = session;
    finish();
    settle(ghost, topLevel()[index]?.getBoundingClientRect());
    hideUntilSettled(index);
  }

  function drop() {
    if (!session) return;
    const { index, target, ghost } = session;
    // Where blocks are drawn now (shifted), for the settle animation after the move.
    const before = new Map(topLevel().map((element) => [element, element.getBoundingClientRect()]));
    finish();
    if (target !== index) {
      const doc = view.state.doc;
      const node = doc.child(index);
      let from = 0;
      for (let i = 0; i < index; i++) from += doc.child(i).nodeSize;
      const tr = view.state.tr.delete(from, from + node.nodeSize);
      let insertAt = 0;
      for (let i = 0; i < target; i++) insertAt += tr.doc.child(i).nodeSize;
      tr.insert(insertAt, node);
      tr.setSelection(TextSelection.near(tr.doc.resolve(insertAt + 1)));
      view.dispatch(tr);
    }
    const blocks = topLevel();
    settle(ghost, blocks[target]?.getBoundingClientRect());
    hideUntilSettled(target);
    if (reduced()) return;
    // FLIP the other blocks from where they were drawn to where they now sit.
    blocks.forEach((element, position) => {
      if (position === target) return;
      const previous = before.get(element);
      if (!previous) return;
      const delta = previous.top - element.getBoundingClientRect().top;
      if (Math.abs(delta) < 1) return;
      element.animate([{ transform: `translateY(${delta}px)` }, { transform: "translateY(0)" }], {
        duration: 220,
        easing: ease,
      });
    });
  }

  function finish() {
    if (session) {
      cancelAnimationFrame(session.frame);
      if (content.hasPointerCapture?.(session.pointerId))
        content.releasePointerCapture(session.pointerId);
    }
    session = null;
    content.classList.remove("is-reordering");
    document.documentElement.classList.remove("is-block-dragging");
    decorate(DecorationSet.empty, false);
    listeners.forEach((listener) => listener(false));
    stop();
  }

  function stop() {
    if (pending) window.clearTimeout(pending.timer);
    pending = null;
    if (session) return;
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("touchend", onTouchEnd);
    window.removeEventListener("touchcancel", onTouchCancel);
    window.removeEventListener("blur", onLeave);
    document.removeEventListener("visibilitychange", onLeave);
  }

  // The handle is draggable for Tiptap's own HTML5 drag; this engine replaces that.
  function blockNativeDrag(event: DragEvent) {
    const target = event.target as HTMLElement | null;
    if (target?.closest?.("[data-block-grip]") || target?.querySelector?.("[data-block-grip]")) {
      event.preventDefault();
      event.stopPropagation();
    }
  }
  document.addEventListener("dragstart", blockNativeDrag, true);

  return {
    begin,
    onDragChange(listener: (dragging: boolean) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    destroy() {
      document.removeEventListener("dragstart", blockNativeDrag, true);
      if (session) {
        session.ghost.remove();
        cancelAnimationFrame(session.frame);
        session = null;
        content.classList.remove("is-reordering");
        document.documentElement.classList.remove("is-block-dragging");
      }
      if (!editor.isDestroyed) editor.unregisterPlugin(decorationKey);
      stop();
      listeners.clear();
    },
  };
}

export type BlockReorder = ReturnType<typeof createBlockReorder>;

export function attachBlockReorder(editor: Editor) {
  let attached: BlockReorder | null = null;
  const pendingListeners = new Set<(dragging: boolean) => void>();
  const attach = () => {
    attached ??= createBlockReorder(editor);
    pendingListeners.forEach((listener) => attached!.onDragChange(listener));
  };

  if (editor.isInitialized) attach();
  else editor.on("create", attach);

  return {
    begin: (event: PointerEvent | React.PointerEvent, pos: number, onTap: () => void) =>
      attached?.begin(event, pos, onTap),
    onDragChange(listener: (dragging: boolean) => void) {
      if (attached) return attached.onDragChange(listener);
      pendingListeners.add(listener);
      return () => pendingListeners.delete(listener);
    },
    destroy() {
      editor.off("create", attach);
      attached?.destroy();
    },
  };
}
