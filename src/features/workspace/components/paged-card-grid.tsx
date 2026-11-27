/**
 * The card grid of a paged workspace list (成果, 文章, 成員): pages load on their own as the
 * reader nears the end, and long lists are virtualized against the window. Returning to the
 * list (closing the editor, or Back) brings the reader to the same place.
 */
import { useRouter, type ParsedLocation } from "@tanstack/react-router";
import {
  defaultRangeExtractor,
  useWindowVirtualizer,
  type VirtualItem,
} from "@tanstack/react-virtual";
import { useIsPresent } from "motion/react";
import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type ReactNode,
  type Ref,
} from "react";
import { AutoLoadRow } from "@/components/ui/auto-load-row";
import { useMediaQuery } from "@/hooks/use-media-query";
import type { NextPageStatus } from "@/hooks/use-next-page";
import { cn } from "@/lib/utils";
import { CardItem } from "./list-toolbar";

/**
 * Lists shorter than this render as a plain CSS grid (and always on the server): a few dozen
 * cards cost less than measuring them, and the first page stays ordinary HTML.
 */
export const VIRTUAL_FROM = 50;
/** Back fills at most this many cards again before restoring the position. */
const RESTORE_LIMIT = 400;
const GAP = 12;

/** Columns per Tailwind breakpoint, matching the grid classes the list uses. */
export type GridColumns = { base: number; sm?: number; md?: number; lg?: number; xl?: number };

type Saved = { count: number; scrollY: number; sizes: VirtualItem[] };
type RowsHandle = { sizes: () => VirtualItem[] };
/** Per list and history entry; kept in memory only, so a reload starts at the top. */
const savedLists = new Map<string, Saved>();

const subscribeNever = () => () => {};
function useHydrated() {
  return useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
}

function useColumns(columns: GridColumns) {
  const sm = useMediaQuery("(min-width: 40rem)");
  const md = useMediaQuery("(min-width: 48rem)");
  const lg = useMediaQuery("(min-width: 64rem)");
  const xl = useMediaQuery("(min-width: 80rem)");
  let count = columns.base;
  if (sm && columns.sm) count = columns.sm;
  if (md && columns.md) count = columns.md;
  if (lg && columns.lg) count = columns.lg;
  if (xl && columns.xl) count = columns.xl;
  return count;
}

function entryKey(location: ParsedLocation) {
  return location.state.__TSR_key ?? location.href;
}

/** Offset from the top of the document, ignoring transforms of entering views. */
function documentTop(element: HTMLElement) {
  let top = 0;
  for (let node: HTMLElement | null = element; node; node = node.offsetParent as HTMLElement | null)
    top += node.offsetTop;
  return top;
}

export function PagedCardGrid<T>({
  label,
  items,
  getKey,
  renderItem,
  columns,
  gridClassName,
  estimateRowHeight,
  restoreKey,
  hasMore,
  status,
  onLoadMore,
  onRetry,
  errorText,
  className,
}: {
  label: string;
  items: readonly T[];
  getKey: (item: T) => string;
  renderItem: (item: T, index: number) => ReactNode;
  columns: GridColumns;
  /** Responsive grid classes for the plain grid; must agree with `columns`. */
  gridClassName: string;
  estimateRowHeight: number;
  /** Names the list and its applied filters; a different list never restores this one. */
  restoreKey: string;
  hasMore: boolean;
  status: NextPageStatus;
  onLoadMore: () => void;
  onRetry: () => void;
  errorText?: string;
  className?: string;
}) {
  const hydrated = useHydrated();
  const cols = useColumns(columns);
  const virtual = hydrated && items.length >= VIRTUAL_FROM;
  const router = useRouter();
  // The history entry this list was opened in; fixed, since leaving updates the router first.
  const [historyKey] = useState(() => entryKey(router.state.location));
  const storeKey = `${restoreKey}@${historyKey}`;
  const [pending, setPending] = useState(() => savedLists.get(storeKey) ?? null);
  const plainList = useRef<HTMLUListElement>(null);
  const plainSizes = useRef<VirtualItem[]>([]);
  const rows = useRef<RowsHandle>(null);
  const present = useIsPresent();
  const scrollY = useRef(0);
  const rowKey = (row: number) => `${cols}:${getKey(items[row * cols])}`;

  // Remember where the reader is while this list is on screen (not while it animates out,
  // when the page beneath has already changed height).
  const track = useEffectEvent(() => {
    if (present && entryKey(router.state.location) === historyKey) scrollY.current = window.scrollY;
  });
  useEffect(() => {
    track();
    window.addEventListener("scroll", track, { passive: true });
    return () => window.removeEventListener("scroll", track);
  }, []);
  // Saved while the virtual rows can still report their measured sizes (layout cleanups run
  // parent first, before the rows' handle is detached).
  const save = useEffectEvent(() => {
    savedLists.delete(storeKey);
    savedLists.set(storeKey, {
      count: items.length,
      scrollY: scrollY.current,
      sizes: rows.current?.sizes() ?? plainSizes.current,
    });
    while (savedLists.size > 20) savedLists.delete(savedLists.keys().next().value!);
  });
  useLayoutEffect(() => () => save(), []);

  // Coming back: load what was shown before (fresh from the server), then return to the spot.
  useEffect(() => {
    if (!pending) return;
    const wanted = Math.min(pending.count, RESTORE_LIMIT);
    if (items.length < wanted && hasMore && status === "idle") return onLoadMore();
    if (items.length < wanted && hasMore && status === "loading") return;
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top: pending.scrollY, behavior: "instant" });
      setPending(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [pending, items.length, hasMore, status, onLoadMore]);

  // While plain, measure the rows so switching to the virtual list keeps every card in place.
  useLayoutEffect(() => {
    const list = plainList.current;
    if (virtual || !list) return;
    const cells = Array.from(list.children) as HTMLElement[];
    const sizes: VirtualItem[] = [];
    plainSizes.current = [];
    for (let row = 0; row * cols < cells.length; row++) {
      const cellsInRow = cells.slice(row * cols, row * cols + cols);
      if (new Set(cellsInRow.map((cell) => cell.offsetTop)).size !== 1) return;
      const size = Math.max(...cellsInRow.map((cell) => cell.offsetHeight));
      sizes.push({ index: row, key: rowKey(row), start: 0, end: size, size, lane: 0 });
    }
    plainSizes.current = sizes;
  });

  return (
    <div className={className}>
      {virtual ? (
        <VirtualRows
          label={label}
          items={items}
          cols={cols}
          getKey={getKey}
          rowKey={rowKey}
          renderItem={renderItem}
          estimateRowHeight={estimateRowHeight}
          hasMore={hasMore}
          initialSizes={() => (pending?.sizes.length ? pending.sizes : plainSizes.current)}
          handle={rows}
        />
      ) : (
        <ul ref={plainList} aria-label={label} className={cn("grid gap-3", gridClassName)}>
          {items.map((item, index) => (
            <CardItem key={getKey(item)} index={index}>
              {renderItem(item, index)}
            </CardItem>
          ))}
        </ul>
      )}
      <AutoLoadRow
        className="mt-3"
        hasMore={hasMore}
        status={status}
        count={items.length}
        onLoad={onLoadMore}
        onRetry={onRetry}
        errorText={errorText}
      />
    </div>
  );
}

function VirtualRows<T>({
  label,
  items,
  cols,
  getKey,
  rowKey,
  renderItem,
  estimateRowHeight,
  hasMore,
  initialSizes,
  handle,
}: {
  label: string;
  items: readonly T[];
  cols: number;
  getKey: (item: T) => string;
  rowKey: (row: number) => string;
  renderItem: (item: T, index: number) => ReactNode;
  estimateRowHeight: number;
  hasMore: boolean;
  initialSizes: () => VirtualItem[];
  handle: Ref<RowsHandle>;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [scrollMargin, setScrollMargin] = useState(0);
  const [initial] = useState(initialSizes);
  // The row holding focus stays rendered, so scrolling away never drops keyboard focus.
  const focusedRow = useRef<number | null>(null);
  const virtualizer = useWindowVirtualizer<HTMLDivElement>({
    count: Math.ceil(items.length / cols),
    estimateSize: () => estimateRowHeight,
    getItemKey: rowKey,
    gap: GAP,
    overscan: 4,
    scrollMargin,
    initialMeasurementsCache: initial,
    initialRect: { width: window.innerWidth, height: window.innerHeight },
    useFlushSync: false,
    rangeExtractor: (range) => {
      const rows = defaultRangeExtractor(range);
      const focused = focusedRow.current;
      if (focused === null || focused >= range.count || rows.includes(focused)) return rows;
      return [...rows, focused].sort((a, b) => a - b);
    },
  });
  useImperativeHandle(handle, () => ({ sizes: () => virtualizer.takeSnapshot() }), [virtualizer]);

  // Content above the list (notices, the header) can change height; keep the margin exact.
  useLayoutEffect(() => {
    const element = container.current;
    if (!element) return;
    const update = () => setScrollMargin(documentTop(element));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, []);

  const rowOf = (event: FocusEvent) => {
    const row = (event.target as Element).closest("[data-index]")?.getAttribute("data-index");
    return row === null || row === undefined ? null : Number(row);
  };

  return (
    <div
      ref={container}
      // Rows group the cards of one grid line, so the list and its items are ARIA roles.
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
      role="list"
      aria-label={label}
      className="relative"
      style={{ height: virtualizer.getTotalSize() }}
      onFocusCapture={(event) => {
        focusedRow.current = rowOf(event);
      }}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) focusedRow.current = null;
      }}
    >
      {virtualizer.getVirtualItems().map((row) => {
        const first = row.index * cols;
        return (
          <div
            key={row.key}
            ref={virtualizer.measureElement}
            data-index={row.index}
            role="none"
            className="absolute inset-x-0 top-0 grid gap-3"
            style={{
              gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              transform: `translateY(${row.start - virtualizer.options.scrollMargin}px)`,
            }}
          >
            {items.slice(first, first + cols).map((item, offset) => (
              <div
                key={getKey(item)}
                // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
                role="listitem"
                aria-posinset={first + offset + 1}
                aria-setsize={hasMore ? -1 : items.length}
                className="min-w-0"
              >
                {renderItem(item, first + offset)}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
