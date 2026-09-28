import { ArrowDown, ArrowUp, Check, Plus, X } from "lucide-react";
import { useCallback, useEffect, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getPostOptions } from "@/features/content/server/post-taxonomy.functions";
import type { PostAuthorDraft } from "@/features/content/hooks/use-content-studio";

export type PostOptions = Extract<Awaited<ReturnType<typeof getPostOptions>>, { state: "ready" }>;

const EXTERNAL = "__external__";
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
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      add();
    } else if (event.key === "Backspace" && !draft && tags.length) {
      onChange(tags.slice(0, -1));
    }
  };
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-md border border-input bg-background px-2 py-1.5 focus-within:ring-2 focus-within:ring-ring/40">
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
}: {
  authors: PostAuthorDraft[];
  members: { id: string; displayName: string }[];
  disabled?: boolean;
  onChange: (authors: PostAuthorDraft[]) => void;
  fallbackNames: { memberId: string | null; displayName: string }[];
}) {
  const update = (index: number, patch: PostAuthorDraft) =>
    onChange(authors.map((author, i) => (i === index ? patch : author)));
  const move = (index: number, offset: number) => {
    const next = [...authors];
    const [entry] = next.splice(index, 1);
    next.splice(index + offset, 0, entry!);
    onChange(next);
  };
  return (
    <div className="grid gap-2">
      {authors.length === 0 && (
        <p className="rounded-md border border-dashed border-border px-3 py-2.5 text-xs text-muted-foreground">
          尚未指定作者；建立時會預設為你。
        </p>
      )}
      <ol className="grid gap-2">
        {authors.map((author, index) => (
          <li key={index} className="grid gap-1.5 rounded-lg border border-border p-2">
            <div className="flex items-center gap-1.5">
              <span className="w-5 shrink-0 text-center text-xs text-muted-foreground tabular-nums">
                {index + 1}
              </span>
              <Select
                value={author.memberId ?? EXTERNAL}
                disabled={disabled}
                onValueChange={(value) =>
                  update(
                    index,
                    value === EXTERNAL
                      ? { memberId: null, externalName: author.externalName ?? "" }
                      : { memberId: value, externalName: null },
                  )
                }
              >
                <SelectTrigger className="h-9 min-w-0 flex-1" aria-label={`第 ${index + 1} 位作者`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {members.map((member) => (
                    <SelectItem key={member.id} value={member.id}>
                      {member.displayName}
                    </SelectItem>
                  ))}
                  {author.memberId && !members.some((member) => member.id === author.memberId) && (
                    <SelectItem value={author.memberId}>
                      {fallbackNames.find((entry) => entry.memberId === author.memberId)
                        ?.displayName ?? "成員"}
                    </SelectItem>
                  )}
                  <SelectItem value={EXTERNAL}>外部作者…</SelectItem>
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label="往前移"
                disabled={disabled || index === 0}
                onClick={() => move(index, -1)}
              >
                <ArrowUp />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label="往後移"
                disabled={disabled || index === authors.length - 1}
                onClick={() => move(index, 1)}
              >
                <ArrowDown />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label="移除作者"
                disabled={disabled}
                onClick={() => onChange(authors.filter((_, i) => i !== index))}
              >
                <X />
              </Button>
            </div>
            {!author.memberId && (
              <Input
                value={author.externalName ?? ""}
                maxLength={120}
                disabled={disabled}
                placeholder="外部作者姓名"
                aria-label={`第 ${index + 1} 位外部作者姓名`}
                onChange={(event) =>
                  update(index, { memberId: null, externalName: event.target.value })
                }
                className="h-9"
              />
            )}
          </li>
        ))}
      </ol>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled || authors.length >= 30}
        onClick={() =>
          onChange([
            ...authors,
            members[0]
              ? {
                  memberId:
                    members.find((member) => !authors.some((a) => a.memberId === member.id))?.id ??
                    members[0].id,
                  externalName: null,
                }
              : { memberId: null, externalName: "" },
          ])
        }
      >
        <Plus />
        新增作者
      </Button>
    </div>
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
        <ul className="grid gap-1.5">
          {selected.map((id) => {
            const publication = byId.get(id);
            return (
              <li
                key={id}
                className="flex items-start gap-2 rounded-lg bg-muted/60 px-3 py-2 text-sm"
              >
                <span className="min-w-0 flex-1">
                  <span className="block leading-snug">{publication?.title ?? "已刪除的成果"}</span>
                  {publication && (
                    <span className="text-xs text-muted-foreground">
                      {publication.year} · {publicationTypes[publication.type] ?? publication.type}
                    </span>
                  )}
                </span>
                {!disabled && (
                  <button
                    type="button"
                    aria-label="移除關聯"
                    className="grid size-6 shrink-0 place-items-center rounded-full hover:bg-foreground/10"
                    onClick={() => toggle(id)}
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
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
