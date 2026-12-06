import { ArrowDown, ArrowUp, Check, Plus, X } from "lucide-react";
import { m, useReducedMotion } from "motion/react";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@ncku-hsulab/ui/button";
import { sectionSurface } from "@ncku-hsulab/ui/list";
import { Popover, PopoverContent, PopoverTrigger } from "@ncku-hsulab/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { initials } from "@/features/members/components/monogram";

export type PersonDraft = { memberId: string | null; externalName: string | null };

/**
 * Ordered people: lab members or external names, in credit order, as rows of one group surface
 * (hairlines between them, no frames); reorder and remove appear on hover (always on touch
 * screens).
 * Used for post authors and publication authors/participants.
 */
export function PeopleOrderEditor({
  people: authors,
  members,
  disabled,
  onChange,
  fallbackNames = [],
  max = 30,
  emptyText,
  addLabel = "新增作者",
  externalLabel = "外部作者",
  requireNames,
  minCount = 0,
  lockedMemberId = null,
  label,
}: {
  people: PersonDraft[];
  members: { id: string; displayName: string }[];
  disabled?: boolean;
  onChange: (people: PersonDraft[]) => void;
  /** Names for members no longer in `members` (left the lab, hidden). */
  fallbackNames?: { memberId: string | null; displayName: string }[];
  max?: number;
  emptyText: string;
  addLabel?: string;
  externalLabel?: string;
  /** External names must be filled in before the form submits. */
  requireNames?: boolean;
  /** Keeps at least this many people (a paper needs one author). */
  minCount?: number;
  /** This member stays listed: it can be reordered but not removed or swapped. */
  lockedMemberId?: string | null;
  label: string;
}) {
  const reduced = useReducedMotion();
  const memberName = (id: string) =>
    members.find((member) => member.id === id)?.displayName ??
    fallbackNames.find((entry) => entry.memberId === id)?.displayName ??
    "成員";
  const update = (index: number, patch: PersonDraft) =>
    onChange(authors.map((author, i) => (i === index ? patch : author)));
  const move = (index: number, offset: number) => {
    const next = [...authors];
    const [entry] = next.splice(index, 1);
    next.splice(index + offset, 0, entry!);
    onChange(next);
  };
  const taken = (except?: string | null) =>
    new Set(
      authors.flatMap((author) =>
        author.memberId && author.memberId !== except ? [author.memberId] : [],
      ),
    );
  return (
    // One group surface; hairlines start at the text, as in the package's rows.
    <div className={sectionSurface}>
      {authors.length === 0 && (
        <p className="px-4 py-3 text-[13px] text-muted-foreground">{emptyText}</p>
      )}
      <ol className="grid" aria-label={label}>
        {authors.map((author, index) => {
          const external = !author.memberId;
          const locked = Boolean(lockedMemberId) && author.memberId === lockedMemberId;
          const name = external
            ? author.externalName || externalLabel
            : memberName(author.memberId!);
          return (
            <m.li
              // Members appear once, so their id is a stable key that lets reordering animate.
              key={author.memberId ?? `external-${index}`}
              layout={reduced ? false : "position"}
              transition={{ type: "spring", stiffness: 520, damping: 42 }}
              className="group relative flex min-h-14 items-center gap-3 px-4 py-2 transition-colors hover:bg-muted/50 focus-within:bg-muted/50 [li+&]:before:absolute [li+&]:before:top-0 [li+&]:before:right-0 [li+&]:before:left-16 [li+&]:before:h-px [li+&]:before:bg-border/80"
            >
              <span
                aria-hidden
                className={cn(
                  "grid size-9 shrink-0 place-items-center rounded-full text-[13px] font-semibold",
                  index === 0
                    ? "bg-primary text-primary-foreground"
                    : external
                      ? "bg-muted text-muted-foreground"
                      : "bg-accent text-accent-foreground",
                )}
              >
                {author.externalName || author.memberId ? initials(name) : "?"}
              </span>
              <span className="grid min-w-0 flex-1">
                {external ? (
                  <input
                    value={author.externalName ?? ""}
                    maxLength={180}
                    disabled={disabled}
                    placeholder={`${externalLabel}姓名`}
                    required={requireNames}
                    aria-label={`第 ${index + 1} 位${externalLabel}姓名`}
                    onChange={(event) =>
                      update(index, { memberId: null, externalName: event.target.value })
                    }
                    className="w-full min-w-0 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground/70"
                  />
                ) : (
                  <PersonPicker
                    members={members}
                    taken={taken(author.memberId)}
                    current={author.memberId}
                    disabled={disabled || locked}
                    externalLabel={externalLabel}
                    onPick={(patch) => update(index, patch)}
                  >
                    <button
                      type="button"
                      disabled={disabled || locked}
                      aria-label={
                        locked
                          ? `第 ${index + 1} 位：${name}`
                          : `第 ${index + 1} 位：${name}，點擊更換`
                      }
                      className="-mx-1 truncate rounded px-1 text-left text-[15px] hover:underline disabled:no-underline"
                    >
                      {name}
                    </button>
                  </PersonPicker>
                )}
                <span className="text-xs text-muted-foreground">
                  {index === 0 ? "第一位" : `第 ${index + 1} 位`} ·{" "}
                  {external ? "外部" : locked ? "你（不可移除）" : "實驗室成員"}
                </span>
              </span>
              {!disabled && (
                // Shown on hover or focus with a mouse; always visible on touch screens.
                <span className="flex shrink-0 items-center opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                  <RowAction label="往前移" disabled={index === 0} onClick={() => move(index, -1)}>
                    <ArrowUp />
                  </RowAction>
                  <RowAction
                    label="往後移"
                    disabled={index === authors.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown />
                  </RowAction>
                  <RowAction
                    label="移除"
                    disabled={authors.length <= minCount || locked}
                    onClick={() => onChange(authors.filter((_, i) => i !== index))}
                  >
                    <X />
                  </RowAction>
                </span>
              )}
            </m.li>
          );
        })}
      </ol>
      {authors.length < max && (
        <PersonPicker
          members={members}
          taken={taken()}
          disabled={disabled}
          externalLabel={externalLabel}
          onPick={(patch) => onChange([...authors, patch])}
        >
          <button
            type="button"
            disabled={disabled}
            className="relative flex min-h-12 w-full items-center gap-3 px-4 text-[15px] text-(--link) transition-colors not-first:before:absolute not-first:before:top-0 not-first:before:right-0 not-first:before:left-16 not-first:before:h-px not-first:before:bg-border/80 hover:bg-muted/50 active:bg-muted/70 disabled:pointer-events-none disabled:opacity-50"
          >
            <span className="grid size-9 place-items-center rounded-full bg-accent">
              <Plus className="size-4" aria-hidden />
            </span>
            {addLabel}
          </button>
        </PersonPicker>
      )}
    </div>
  );
}

function RowAction({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="size-8 rounded-full text-muted-foreground hover:text-foreground [&_svg]:size-4"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

/** Searchable member list with an external-author option; used to add and to replace. */
function PersonPicker({
  members,
  taken,
  current,
  disabled,
  externalLabel,
  onPick,
  children,
}: {
  externalLabel: string;
  members: { id: string; displayName: string }[];
  taken: Set<string>;
  current?: string | null;
  disabled?: boolean;
  onPick: (author: PersonDraft) => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const pick = (author: PersonDraft) => {
    onPick(author);
    setOpen(false);
  };
  const available = members.filter((member) => !taken.has(member.id));
  return (
    <Popover open={open && !disabled} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent className="w-[min(18rem,calc(100vw-2rem))] p-0" align="start">
        <Command>
          <CommandInput placeholder="搜尋成員…" />
          <CommandList>
            <CommandEmpty>找不到符合的成員。</CommandEmpty>
            {available.map((member) => (
              <CommandItem
                key={member.id}
                value={member.displayName}
                onSelect={() => pick({ memberId: member.id, externalName: null })}
              >
                <span
                  aria-hidden
                  className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-[11px] font-semibold text-accent-foreground"
                >
                  {initials(member.displayName)}
                </span>
                <span className="min-w-0 flex-1 truncate">{member.displayName}</span>
                {member.id === current && <Check className="size-4" />}
              </CommandItem>
            ))}
            <CommandItem
              value="外部作者 external"
              onSelect={() => pick({ memberId: null, externalName: "" })}
            >
              <span
                aria-hidden
                className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"
              >
                <Plus className="size-3.5" />
              </span>
              {externalLabel}…
            </CommandItem>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
