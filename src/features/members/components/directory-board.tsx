import {
  closestCenter,
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowUpRight,
  Check,
  Crown,
  GripVertical,
  MoreHorizontal,
  PenLine,
  Plus,
  RotateCw,
  Trash2,
} from "lucide-react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@ncku-hsulab/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@ncku-hsulab/ui/dropdown-menu";
import { Input } from "@ncku-hsulab/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@ncku-hsulab/ui/popover";
import { Switch } from "@ncku-hsulab/ui/switch";
import { useConfirm } from "@/features/workspace/components/confirm";
import { ActionRow, Section, sectionSurface } from "@ncku-hsulab/ui/list";
import { DelayedSpinner, PageState } from "@ncku-hsulab/ui/loading";
import { ListSkeleton } from "@ncku-hsulab/ui/skeleton";
import { StatusText } from "@ncku-hsulab/ui/status-text";
import { MemberAvatar } from "@/features/workspace/components/member-avatar";
import { setMemberListed } from "@/features/members/server/member-admin.functions";
import {
  getMemberDirectory,
  saveMemberDirectory,
} from "@/features/members/server/member-directory.functions";
import {
  addGroup as withGroup,
  BOX,
  dropWithin,
  FEATURED,
  FEATURED_LIMIT,
  GROUP,
  layoutOf,
  moveAcross,
  moveGroup,
  removeGroup as withoutGroup,
  UNGROUPED,
  withSavedIds,
  type Board,
  type GroupMeta,
} from "@/features/members/lib/directory-board";
import { cn } from "@/lib/utils";
import { useLoaderSeed } from "@/hooks/use-loader-seed";

/*
 * 公開頁面: the public member directory as a board. Featured people lead the page; groups
 * (博士班, 碩二…) follow in the order shown. Drag people within or between boxes and drag
 * groups by their handle; every change saves on its own. Keyboard: focus a handle, Space to
 * pick up, arrows to move, Space to drop.
 */

type Person = {
  id: string;
  displayName: string;
  title: string | null;
  avatarUpdatedAt: string | null;
  isListed: boolean;
  version: number;
};
const boardSkeleton = <ListSkeleton variant="profile" caption groups={2} rows={4} />;
const spring = { type: "spring" as const, stiffness: 420, damping: 40, mass: 0.9 };

const errorText: Record<string, string> = {
  CONFLICT: "其他人剛調整過排列，已重新載入。",
  FORBIDDEN: "需要網站管理權限。",
  INVALID: "排列內容無效，已重新載入。",
  UNAVAILABLE: "暫時無法儲存，稍後會再試。",
};

/** Groups only collide with groups; people with people and boxes. */
const collision: CollisionDetection = (args) => {
  const group = String(args.active.id).startsWith(GROUP);
  const droppableContainers = args.droppableContainers.filter(
    (container) => String(container.id).startsWith(GROUP) === group,
  );
  return (group ? closestCenter : closestCorners)({ ...args, droppableContainers });
};

function Handle({
  label,
  listeners,
  attributes,
  setRef,
}: {
  label: string;
  listeners: ReturnType<typeof useSortable>["listeners"];
  attributes: ReturnType<typeof useSortable>["attributes"];
  setRef: (element: HTMLElement | null) => void;
}) {
  return (
    <button
      type="button"
      ref={setRef}
      {...attributes}
      {...listeners}
      aria-label={label}
      className="-ml-1.5 grid size-10 shrink-0 cursor-grab touch-none place-items-center rounded-full text-muted-foreground/70 transition-colors hover:bg-muted hover:text-foreground focus-inset active:cursor-grabbing"
    >
      <GripVertical className="size-4" aria-hidden />
    </button>
  );
}

function PersonRow({
  person,
  handle,
  onListed,
  onEdit,
  toggling,
  lifted,
}: {
  person: Person;
  handle: ReactNode;
  onListed?: (next: boolean) => void;
  onEdit?: () => void;
  toggling?: boolean;
  lifted?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex min-h-16 items-center gap-3 bg-card px-3 py-2.5",
        lifted && "rounded-2xl shadow-[0_18px_40px_-12px_rgb(16_26_16/0.35)] ring-1 ring-border",
      )}
    >
      {handle}
      <MemberAvatar
        memberId={person.id}
        name={person.displayName}
        hasPhoto={Boolean(person.avatarUpdatedAt)}
        className={cn("size-10 text-sm", !person.isListed && "opacity-50")}
      />
      <span className="min-w-0 flex-1">
        <span
          className={cn("block truncate font-medium", !person.isListed && "text-muted-foreground")}
        >
          {person.displayName}
        </span>
        <span className="block truncate text-[13px] text-muted-foreground">
          {person.isListed ? person.title || "未填職稱" : "不公開"}
        </span>
      </span>
      {onEdit && (
        <Button
          variant="ghost"
          size="icon"
          className="size-9 shrink-0 rounded-full text-muted-foreground"
          aria-label={`編輯${person.displayName}的內容`}
          onClick={onEdit}
        >
          <PenLine className="size-4" />
        </Button>
      )}
      {onListed && (
        <span className="flex shrink-0 items-center gap-2">
          <DelayedSpinner pending={Boolean(toggling)} className="size-4 text-muted-foreground" />
          <Switch
            checked={person.isListed}
            // A second flip while one saves does nothing; the switch keeps its look.
            aria-disabled={toggling || undefined}
            onCheckedChange={(next) => !toggling && onListed(next)}
            aria-label={`${person.displayName}公開顯示`}
          />
        </span>
      )}
    </div>
  );
}

function SortablePerson(props: {
  person: Person;
  onListed: (next: boolean) => void;
  onEdit: () => void;
  toggling: boolean;
}) {
  const reduced = useReducedMotion();
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: props.person.id });
  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        transition: reduced ? undefined : transition,
      }}
      className={cn("relative", isDragging && "z-10 opacity-35")}
    >
      <PersonRow
        {...props}
        handle={
          <Handle
            label={`拖曳${props.person.displayName}`}
            listeners={listeners}
            attributes={attributes}
            setRef={setActivatorNodeRef}
          />
        }
      />
    </li>
  );
}

/** A box people can be dropped into, even when empty. */
function PeopleBox({
  boxKey,
  ids,
  people,
  empty,
  render,
}: {
  boxKey: string;
  ids: string[];
  people: Map<string, Person>;
  empty: string;
  render: (person: Person) => ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `${BOX}${boxKey}` });
  return (
    <SortableContext id={boxKey} items={ids} strategy={verticalListSortingStrategy}>
      <ul
        ref={setNodeRef}
        className={cn(
          sectionSurface,
          "min-h-16 transition-shadow [&>li+li]:border-t [&>li+li]:border-border/80",
          isOver && ids.length === 0 && "ring-2 ring-primary/40",
        )}
      >
        {ids.length === 0 ? (
          <li className="grid min-h-16 place-items-center px-4 text-[13px] text-muted-foreground">
            {empty}
          </li>
        ) : (
          ids.map((id) => {
            const person = people.get(id);
            return person ? render(person) : null;
          })
        )}
      </ul>
    </SortableContext>
  );
}

function GroupEditor({
  meta,
  onSave,
  children,
  defaultOpen,
}: {
  meta: GroupMeta;
  onSave: (meta: Pick<GroupMeta, "name" | "nameEn">) => void;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(Boolean(defaultOpen));
  const [name, setName] = useState(meta.name);
  const [nameEn, setNameEn] = useState(meta.nameEn ?? "");
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setName(meta.name);
          setNameEn(meta.nameEn ?? "");
        }
      }}
    >
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align="start" className="w-[min(18rem,calc(100vw-2rem))] p-3">
        <form
          className="grid gap-2.5"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) return;
            onSave({ name: name.trim(), nameEn: nameEn.trim() || null });
            setOpen(false);
          }}
        >
          <Input
            value={name}
            maxLength={40}
            onChange={(event) => setName(event.target.value)}
            placeholder="組別名稱，例如：博士班"
            aria-label="組別名稱"
            className="h-11 rounded-xl"
          />
          <Input
            value={nameEn}
            maxLength={60}
            onChange={(event) => setNameEn(event.target.value)}
            placeholder="English (optional)"
            aria-label="英文名稱"
            className="h-11 rounded-xl"
          />
          <Button type="submit" className="h-10 rounded-full" disabled={!name.trim()}>
            <Check />
            完成
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

function SortableGroup({
  groupKey,
  meta,
  count,
  editing,
  onRename,
  onDelete,
  children,
}: {
  groupKey: string;
  meta: GroupMeta;
  count: number;
  editing: boolean;
  onRename: (meta: Pick<GroupMeta, "name" | "nameEn">) => void;
  onDelete: () => void;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: `${GROUP}${groupKey}` });
  return (
    <section
      ref={setNodeRef}
      aria-label={meta.name}
      style={{
        transform: CSS.Translate.toString(transform),
        transition: reduced ? undefined : transition,
      }}
      className={cn("relative mb-6", isDragging && "z-20 opacity-60")}
    >
      <header className="mb-2 flex min-h-10 items-center gap-1 pl-1">
        <Handle
          label={`拖曳組別${meta.name}`}
          listeners={listeners}
          attributes={attributes}
          setRef={setActivatorNodeRef}
        />
        <GroupEditor meta={meta} onSave={onRename} defaultOpen={editing}>
          <button
            type="button"
            className="min-w-0 truncate rounded-lg px-1.5 py-1 text-left text-[15px] font-semibold hover:bg-muted"
          >
            {meta.name}
            {meta.nameEn && (
              <span className="ml-2 text-[13px] font-normal text-muted-foreground">
                {meta.nameEn}
              </span>
            )}
          </button>
        </GroupEditor>
        <span className="font-mono text-xs text-muted-foreground">{count}</span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="ml-auto size-9 rounded-full text-muted-foreground"
              aria-label={`${meta.name}的選項`}
            >
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem variant="destructive" onSelect={onDelete}>
              <Trash2 />
              刪除組別
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      {children}
    </section>
  );
}

export type Directory = Awaited<ReturnType<typeof getMemberDirectory>>;
type Loaded = Directory;

function boardOf(data: Extract<Loaded, { state: "ready" }>): Board {
  const groups: Record<string, GroupMeta> = {};
  const boxes: Record<string, string[]> = {
    [FEATURED]: data.featured,
    [UNGROUPED]: data.ungrouped,
  };
  for (const group of data.groups) {
    groups[group.id] = { id: group.id, name: group.name, nameEn: group.nameEn };
    boxes[group.id] = group.members;
  }
  return { order: data.groups.map((group) => group.id), boxes, groups };
}

export function DirectoryBoard({
  initial,
  onEdit,
}: {
  initial: Directory | null;
  onEdit: (id: string) => void;
}) {
  const reduced = useReducedMotion();
  const confirm = useConfirm();
  const ready = initial?.state === "ready" ? initial : null;
  const [state, setState] = useState<"loading" | "ready" | "error">(
    ready ? "ready" : initial ? "error" : "loading",
  );
  const [board, setBoard] = useState<Board>(() =>
    ready ? boardOf(ready) : { order: [], boxes: {}, groups: {} },
  );
  const [people, setPeople] = useState(
    () => new Map<string, Person>(ready?.members.map((member) => [member.id, member]) ?? []),
  );
  const [active, setActive] = useState<string | null>(null);
  const [save, setSave] = useState<"saved" | "saving" | "failed">("saved");
  const [toggling, setToggling] = useState<string | null>(null);
  const [editingGroup, setEditingGroup] = useState<string | null>(null);
  const revision = useRef(ready?.revision ?? 1);
  const pending = useRef(false);
  const running = useRef(false);
  // The board as last set, for saves that start before React re-renders.
  const boardRef = useRef(board);
  const dragStart = useRef<Board | null>(null);
  // A newer read (a revisit's background reload, a refresh after a write) replaces the board
  // while nothing is being dragged, renamed, switched or saved, and only when it is not older
  // than the board this page last saved.
  useLoaderSeed(
    initial,
    active === null && save === "saved" && toggling === null && editingGroup === null,
    (source) => {
      if (source?.state !== "ready" || source.revision < revision.current) return;
      revision.current = source.revision;
      boardRef.current = boardOf(source);
      setPeople(new Map(source.members.map((member) => [member.id, member])));
      setBoard(boardRef.current);
      setState("ready");
    },
  );

  const load = useCallback(async () => {
    const data = await getMemberDirectory();
    if (data.state !== "ready") {
      setState("error");
      return;
    }
    revision.current = data.revision;
    boardRef.current = boardOf(data);
    setPeople(new Map(data.members.map((member) => [member.id, member])));
    setBoard(boardRef.current);
    setState("ready");
  }, []);

  /** Saves the latest board; changes made meanwhile are saved right after. */
  const flush = useCallback(async () => {
    if (running.current) {
      pending.current = true;
      return;
    }
    running.current = true;
    setSave("saving");
    try {
      do {
        pending.current = false;
        const snapshot = boardRef.current;
        const result = await saveMemberDirectory({
          data: { revision: revision.current, ...layoutOf(snapshot) },
        });
        if (!result.ok) {
          if (result.error === "UNAVAILABLE") {
            setSave("failed");
            return;
          }
          toast.error(errorText[result.error] ?? errorText.UNAVAILABLE);
          await load();
          setSave("saved");
          return;
        }
        revision.current = result.revision;
        // New groups learn their ids, matched by their place in the saved order.
        boardRef.current = withSavedIds(boardRef.current, snapshot.order, result.groupIds);
        setBoard((current) => withSavedIds(current, snapshot.order, result.groupIds));
      } while (pending.current);
      setSave("saved");
    } catch {
      setSave("failed");
    } finally {
      running.current = false;
    }
  }, [load]);

  const change = (next: Board | ((current: Board) => Board)) => {
    setBoard((current) => {
      const value = typeof next === "function" ? next(current) : next;
      boardRef.current = value;
      return value;
    });
    void Promise.resolve().then(flush);
  };

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragStart(event: DragStartEvent) {
    setActive(String(event.active.id));
    dragStart.current = board;
  }

  // People move into another box as soon as they hover it, so the others make room live.
  function onDragOver(event: DragOverEvent) {
    const activeId = String(event.active.id);
    if (activeId.startsWith(GROUP) || !event.over) return;
    const overId = String(event.over.id);
    setBoard((current) => {
      const next = moveAcross(current, activeId, overId);
      boardRef.current = next;
      return next;
    });
  }

  function onDragEnd(event: DragEndEvent) {
    const activeId = String(event.active.id);
    const overId = event.over ? String(event.over.id) : null;
    setActive(null);
    dragStart.current = null;
    if (activeId.startsWith(GROUP)) {
      if (overId?.startsWith(GROUP))
        change((current) =>
          moveGroup(current, activeId.slice(GROUP.length), overId.slice(GROUP.length)),
        );
      return;
    }
    const featured = boardRef.current.boxes[FEATURED] ?? [];
    if (
      overId &&
      !featured.includes(activeId) &&
      featured.length >= FEATURED_LIMIT &&
      (overId === `${BOX}${FEATURED}` || featured.includes(overId))
    )
      toast.info(`精選最多 ${FEATURED_LIMIT} 人，請先移出一位。`);
    change((current) => dropWithin(current, activeId, overId));
  }

  function onDragCancel() {
    setActive(null);
    if (dragStart.current) {
      boardRef.current = dragStart.current;
      setBoard(dragStart.current);
    }
    dragStart.current = null;
  }

  function addGroup() {
    const key = `new-${crypto.randomUUID()}`;
    setEditingGroup(key);
    change((current) => withGroup(current, key));
  }

  async function removeGroup(key: string) {
    const meta = board.groups[key]!;
    const count = board.boxes[key]?.length ?? 0;
    if (
      count &&
      !(await confirm(`${count} 位成員會移到「未分組」。`, {
        title: `刪除「${meta.name}」？`,
        confirmLabel: "刪除組別",
        destructive: true,
      }))
    )
      return;
    change((current) => withoutGroup(current, key));
  }

  async function setListed(person: Person, next: boolean) {
    if (toggling === person.id) return;
    setToggling(person.id);
    const update = (fields: Partial<Person>) =>
      setPeople((current) => new Map(current).set(person.id, { ...person, ...fields }));
    update({ isListed: next });
    try {
      const result = await setMemberListed({
        data: { id: person.id, version: person.version, isListed: next },
      });
      if (!result.ok) throw new Error(result.error);
      update({ isListed: next, version: result.item.version });
    } catch {
      update({ isListed: person.isListed });
      toast.error("暫時無法更新公開狀態，請重新整理後再試。");
    } finally {
      setToggling(null);
    }
  }

  // Every return has the same PageState at its root, so the board fades in over a placeholder.
  if (state !== "ready")
    return (
      <PageState
        status={state}
        skeleton={boardSkeleton}
        message="排列暫時無法讀取。"
        onRetry={() => {
          setState("loading");
          void load();
        }}
      />
    );

  const row = (person: Person) => (
    <SortablePerson
      key={person.id}
      person={person}
      onListed={(next) => void setListed(person, next)}
      onEdit={() => onEdit(person.id)}
      toggling={toggling === person.id}
    />
  );
  const dragged = active && !active.startsWith(GROUP) ? people.get(active) : undefined;
  const listedCount = [...people.values()].filter((person) => person.isListed).length;

  return (
    <PageState status="ready" skeleton={boardSkeleton}>
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 px-1">
        <p className="text-[13px] text-muted-foreground">
          {listedCount} 位公開 · 拖曳{" "}
          <GripVertical className="inline size-3.5 align-[-2px]" aria-hidden /> 調整順序與組別
        </p>
        {/* Saved is the normal state and says nothing; saving shows a small spinner. */}
        <span aria-live="polite" className="inline-flex min-h-5 items-center gap-1.5 text-[13px]">
          <DelayedSpinner
            pending={save === "saving"}
            label="儲存中"
            className="size-3.5 text-muted-foreground"
          />
          {save === "failed" && (
            <>
              <StatusText label="未儲存" tone="bad" />
              <button
                type="button"
                onClick={() => void flush()}
                className="inline-flex min-h-11 items-center gap-1 font-medium text-link underline decoration-current/30 underline-offset-4 hover:decoration-current"
              >
                <RotateCw className="size-3.5" aria-hidden />
                重試
              </button>
            </>
          )}
        </span>
        <a
          href="/zh/members"
          target="_blank"
          rel="noopener noreferrer"
          className="ml-auto inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
        >
          查看成員頁
          <ArrowUpRight className="size-3.5" aria-hidden />
        </a>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={collision}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={onDragCancel}
        accessibility={{
          screenReaderInstructions: {
            draggable: "按空白鍵拿起，方向鍵移動，再按空白鍵放下；Esc 取消。",
          },
        }}
      >
        <section aria-label="主要展示者" className="mb-8">
          <header className="mb-2 flex min-h-10 items-center gap-2 px-1">
            <Crown className="size-4 text-primary" aria-hidden />
            <h2 className="text-[15px] font-semibold">主要展示者</h2>
            <span className="text-[13px] text-muted-foreground">在成員頁最上方展開介紹</span>
          </header>
          <PeopleBox
            boxKey={FEATURED}
            ids={board.boxes[FEATURED] ?? []}
            people={people}
            empty="把教授拖到這裡"
            render={row}
          />
        </section>

        <SortableContext
          items={board.order.map((key) => `${GROUP}${key}`)}
          strategy={verticalListSortingStrategy}
        >
          <AnimatePresence initial={false}>
            {board.order.map((key) => (
              <m.div
                key={key}
                initial={reduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                transition={spring}
              >
                <SortableGroup
                  groupKey={key}
                  meta={board.groups[key]!}
                  count={board.boxes[key]?.length ?? 0}
                  editing={editingGroup === key}
                  onRename={(meta) => {
                    setEditingGroup(null);
                    change((current) => ({
                      ...current,
                      groups: { ...current.groups, [key]: { ...current.groups[key]!, ...meta } },
                    }));
                  }}
                  onDelete={() => void removeGroup(key)}
                >
                  <PeopleBox
                    boxKey={key}
                    ids={board.boxes[key] ?? []}
                    people={people}
                    empty="拖曳成員到這個組別"
                    render={row}
                  />
                </SortableGroup>
              </m.div>
            ))}
          </AnimatePresence>
        </SortableContext>

        <Section label="新增組別" className="mb-8">
          <ActionRow
            icon={Plus}
            label="新增組別"
            onClick={addGroup}
            disabled={board.order.length >= 30}
          />
        </Section>

        <section aria-label="未分組" className="mb-6">
          <header className="mb-2 flex min-h-10 items-center gap-2 px-1">
            <h2 className="text-[15px] font-semibold text-muted-foreground">未分組</h2>
            <span className="text-[13px] text-muted-foreground">顯示在成員頁最後</span>
          </header>
          <PeopleBox
            boxKey={UNGROUPED}
            ids={board.boxes[UNGROUPED] ?? []}
            people={people}
            empty="所有成員都已分組"
            render={row}
          />
        </section>

        <DragOverlay dropAnimation={reduced ? null : undefined}>
          {dragged && (
            <PersonRow
              person={dragged}
              lifted
              handle={
                <span className="-ml-1.5 grid size-10 shrink-0 place-items-center text-foreground">
                  <GripVertical className="size-4" aria-hidden />
                </span>
              }
            />
          )}
        </DragOverlay>
      </DndContext>
    </PageState>
  );
}
