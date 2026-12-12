import { Check, Plus, X } from "lucide-react";
import { useCallback, useEffect, useState, type KeyboardEvent } from "react";
import { PeopleOrderEditor } from "@/features/workspace/components/people-order-editor";
import { Button } from "@ncku-hsulab/ui/button";
import { Row, Section, sectionSurface } from "@ncku-hsulab/ui/list";
import { Popover, PopoverContent, PopoverTrigger } from "@ncku-hsulab/ui/popover";
import { cn } from "@/lib/utils";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { getPostOptions } from "@/features/content/server/post-taxonomy.functions";
import type { PostAuthorDraft } from "@/features/content/hooks/use-content-studio";

export type PostOptions = Extract<Awaited<ReturnType<typeof getPostOptions>>, { state: "ready" }>;

export const localeNames = { zh: "中文", en: "English" } as const;
export const publicationTypes: Record<string, string> = {
  JOURNAL_ARTICLE: "期刊論文",
  CONFERENCE_PAPER: "會議論文",
  RESEARCH: "研究",
  RESEARCH_UPDATE: "研究進度",
  PROJECT: "專案",
};

/** Categories, series, members and publications the post editor offers. */
export function usePostOptions(enabled: boolean) {
  const [options, setOptions] = useState<PostOptions | null>(null);
  const reload = useCallback(async () => {
    try {
      const result = await getPostOptions();
      if (result.state === "ready") setOptions(result);
    } catch {
      /* The fields stay usable with what was loaded before. */
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react/set-state-in-effect -- options load once per editor
    if (enabled) void reload();
  }, [enabled, reload]);
  return { options, reload };
}

export function TagInput({
  id,
  tags,
  disabled,
  onChange,
}: {
  id: string;
  tags: string[];
  disabled?: boolean;
  onChange: (tags: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const value = draft.trim().replace(/^#/, "").slice(0, 40);
    setDraft("");
    if (!value || tags.length >= 12) return;
    if (tags.some((tag) => tag.toLocaleLowerCase() === value.toLocaleLowerCase())) return;
    onChange([...tags, value]);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      add();
    } else if (event.key === "Backspace" && !draft && tags.length) {
      onChange(tags.slice(0, -1));
    }
  };
  return (
    <div
      className={cn(
        sectionSurface,
        "flex min-h-12 flex-wrap items-center gap-1.5 px-3 py-2 focus-within:inset-ring focus-within:inset-ring-ring/60",
      )}
    >
      {tags.map((tag) => (
        <span
          key={tag}
          className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs"
        >
          #{tag}
          {!disabled && (
            <button
              type="button"
              aria-label={`移除標籤 ${tag}`}
              className="grid size-4 place-items-center rounded-full hover:bg-foreground/10"
              onClick={() => onChange(tags.filter((entry) => entry !== tag))}
            >
              <X className="size-3" />
            </button>
          )}
        </span>
      ))}
      <input
        id={id}
        value={draft}
        disabled={disabled || tags.length >= 12}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={onKeyDown}
        onBlur={add}
        maxLength={40}
        placeholder={tags.length ? "" : "例如 volleyball"}
        className="min-w-24 flex-1 bg-transparent py-1 text-sm outline-none"
      />
    </div>
  );
}

export function AuthorEditor({
  authors,
  members,
  disabled,
  onChange,
  fallbackNames,
  lockedMemberId,
}: {
  lockedMemberId?: string | null;
  authors: PostAuthorDraft[];
  members: { id: string; displayName: string }[];
  disabled?: boolean;
  onChange: (authors: PostAuthorDraft[]) => void;
  fallbackNames: { memberId: string | null; displayName: string }[];
}) {
  return (
    <PeopleOrderEditor
      people={authors}
      members={members}
      disabled={disabled}
      onChange={onChange}
      fallbackNames={fallbackNames}
      lockedMemberId={lockedMemberId}
      emptyText="尚未指定作者；建立時會預設為你。"
      label="作者"
    />
  );
}

export function PublicationPicker({
  selected,
  publications,
  disabled,
  onChange,
}: {
  selected: string[];
  publications: PostOptions["publications"];
  disabled?: boolean;
  onChange: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const byId = new Map(publications.map((entry) => [entry.id, entry]));
  const toggle = (id: string) =>
    onChange(
      selected.includes(id)
        ? selected.filter((entry) => entry !== id)
        : [...selected, id].slice(0, 20),
    );
  return (
    <div className="grid gap-2">
      {selected.length > 0 && (
        <Section label="相關成果">
          {selected.map((id) => {
            const publication = byId.get(id);
            return (
              <Row
                key={id}
                label={publication?.title ?? "已刪除的成果"}
                detail={
                  publication &&
                  `${publication.year} · ${publicationTypes[publication.type] ?? publication.type}`
                }
                trailing={
                  !disabled && (
                    <button
                      type="button"
                      aria-label={`移除關聯：${publication?.title ?? "已刪除的成果"}`}
                      className="-my-1 grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted active:bg-muted"
                      onClick={() => toggle(id)}
                    >
                      <X className="size-4" aria-hidden />
                    </button>
                  )
                }
              />
            );
          })}
        </Section>
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="justify-self-start rounded-full text-(--link)"
            disabled={disabled || selected.length >= 20}
          >
            <Plus />
            關聯專案或成果
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[min(22rem,calc(100vw-2rem))] p-0" align="start">
          <Command>
            <CommandInput placeholder="搜尋標題…" />
            <CommandList>
              <CommandEmpty>找不到符合的成果。</CommandEmpty>
              {publications.map((publication) => (
                <CommandItem
                  key={publication.id}
                  value={`${publication.title} ${publication.year}`}
                  onSelect={() => toggle(publication.id)}
                >
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 leading-snug">{publication.title}</span>
                    <span className="text-xs text-muted-foreground">
                      {publication.year} · {publicationTypes[publication.type] ?? publication.type}
                    </span>
                  </span>
                  {selected.includes(publication.id) && <Check className="size-4" />}
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
