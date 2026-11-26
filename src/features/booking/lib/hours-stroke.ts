/**
 * Painting working hours on a week of half-hour cells. A stroke covers the rectangle from
 * the cell it started on to the cell under the pointer, laid over the cells as they were
 * when it started, so dragging back undoes what it passed.
 */
export type Cells = boolean[][];
export type Cell = { weekday: number; index: number };
/** Columns run Monday to Sunday. */
export const weekOrder = [1, 2, 3, 4, 5, 6, 0];

function rectangle(origin: Cell, current: Cell): Cell[] {
  const columns = [weekOrder.indexOf(origin.weekday), weekOrder.indexOf(current.weekday)].sort(
    (a, b) => a - b,
  );
  const rows = [origin.index, current.index].sort((a, b) => a - b);
  const cells: Cell[] = [];
  for (let column = columns[0]!; column <= columns[1]!; column++)
    for (let index = rows[0]!; index <= rows[1]!; index++)
      cells.push({ weekday: weekOrder[column]!, index });
  return cells;
}

/**
 * Whether the stroke paints (true) or clears (false). Starting on an empty cell paints.
 * Starting on a painted one clears while the stroke covers only painted time, and paints
 * once it reaches empty time, so extending or redrawing an existing block just works.
 */
export function strokePaints(base: Cells, origin: Cell, current: Cell) {
  if (!base[origin.weekday]![origin.index]) return true;
  return rectangle(origin, current).some(({ weekday, index }) => !base[weekday]![index]);
}

export function applyStroke(base: Cells, origin: Cell, current: Cell): Cells {
  const paints = strokePaints(base, origin, current);
  const next = base.map((day) => [...day]);
  for (const { weekday, index } of rectangle(origin, current)) next[weekday]![index] = paints;
  return next;
}
