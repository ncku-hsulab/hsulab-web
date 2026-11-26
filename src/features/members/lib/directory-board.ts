/*
 * The 公開頁面 board as plain data: featured people, groups in order and the people in each
 * box. Drag handlers only call these, so the moves are testable without a browser.
 */

export type GroupMeta = { id: string | null; name: string; nameEn: string | null };
export type Board = {
  /** Group keys in display order. */
  order: string[];
  /** Member ids per box: FEATURED, UNGROUPED and each group key. */
  boxes: Record<string, string[]>;
  groups: Record<string, GroupMeta>;
};

export const FEATURED = "featured";
/** The server keeps at most this many featured people. */
export const FEATURED_LIMIT = 20;
export const UNGROUPED = "ungrouped";
/** Drag ids: groups and empty-box drop zones are told apart from member ids by a prefix. */
export const GROUP = "group:";
export const BOX = "box:";

/** Where a dragged or hovered id lives: a member's box, or the box itself. */
export function boxOf(board: Board, id: string): string | null {
  if (id.startsWith(BOX)) return id.slice(BOX.length);
  return Object.keys(board.boxes).find((key) => board.boxes[key]!.includes(id)) ?? null;
}

function moveItem<T>(items: T[], from: number, to: number): T[] {
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
}

/** While dragging: a person entering another box takes the hovered person's place. */
export function moveAcross(board: Board, personId: string, overId: string): Board {
  const from = boxOf(board, personId);
  const to = boxOf(board, overId);
  if (!from || !to || from === to) return board;
  const target = board.boxes[to]!;
  if (to === FEATURED && target.length >= FEATURED_LIMIT) return board;
  const at = overId.startsWith(BOX) ? target.length : Math.max(0, target.indexOf(overId));
  return {
    ...board,
    boxes: {
      ...board.boxes,
      [from]: board.boxes[from]!.filter((id) => id !== personId),
      [to]: [...target.slice(0, at), personId, ...target.slice(at)],
    },
  };
}

/** On drop: the final position within the box the person ended up in. */
export function dropWithin(board: Board, personId: string, overId: string | null): Board {
  const box = boxOf(board, personId);
  if (!box || !overId) return board;
  const ids = board.boxes[box]!;
  const from = ids.indexOf(personId);
  const to = overId.startsWith(BOX) ? ids.length - 1 : ids.indexOf(overId);
  if (to < 0 || from === to) return board;
  return { ...board, boxes: { ...board.boxes, [box]: moveItem(ids, from, to) } };
}

export function moveGroup(board: Board, groupKey: string, overGroupKey: string): Board {
  const from = board.order.indexOf(groupKey);
  const to = board.order.indexOf(overGroupKey);
  if (from < 0 || to < 0 || from === to) return board;
  return { ...board, order: moveItem(board.order, from, to) };
}

export function addGroup(board: Board, key: string, name = "新組別"): Board {
  return {
    order: [...board.order, key],
    boxes: { ...board.boxes, [key]: [] },
    groups: { ...board.groups, [key]: { id: null, name, nameEn: null } },
  };
}

/** Removing a group keeps its people: they move to the end of 未分組. */
export function removeGroup(board: Board, key: string): Board {
  const { [key]: moved = [], ...boxes } = board.boxes;
  const { [key]: _removed, ...groups } = board.groups;
  return {
    order: board.order.filter((item) => item !== key),
    boxes: { ...boxes, [UNGROUPED]: [...(boxes[UNGROUPED] ?? []), ...moved] },
    groups,
  };
}

/** What the server stores: featured, groups (new ones without id) and the rest. */
export function layoutOf(board: Board) {
  return {
    featured: board.boxes[FEATURED] ?? [],
    groups: board.order.map((key) => ({
      ...board.groups[key]!,
      members: board.boxes[key] ?? [],
    })),
    ungrouped: board.boxes[UNGROUPED] ?? [],
  };
}

/** After a save, groups created in it learn their ids (matched by their saved position). */
export function withSavedIds(board: Board, savedOrder: string[], ids: string[]): Board {
  const byKey = new Map(savedOrder.map((key, index) => [key, ids[index] ?? null]));
  return {
    ...board,
    groups: Object.fromEntries(
      Object.entries(board.groups).map(([key, meta]) => [
        key,
        meta.id ? meta : { ...meta, id: byKey.get(key) ?? null },
      ]),
    ),
  };
}
