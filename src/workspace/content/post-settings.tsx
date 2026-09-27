import { ArrowDown, ArrowUp, Check, Languages, Plus, X } from "lucide-react";
import { useCallback, useEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { getPostOptions } from "../../post-taxonomy.functions";
import { StatusBadge } from "../status-badge";
import type { ContentStudio, PostAuthorDraft } from "./use-content-studio";

export type PostOptions = Extract<Awaited<ReturnType<typeof getPostOptions>>, { state: "ready" }>;

const NONE = "__none__";
const EXTERNAL = "__external__";
export const localeNames = { zh: "中文", en: "English" } as const;
const publicationTypes: Record<string, string> = {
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

function Field({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  hint?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={htmlFor} className="text-[13px]">
        {label}
      </Label>
      {children}
      {hint && <p className="text-xs text-pretty text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Language, summary, category, series, tags, authors and related outputs of a post. */
export function PostSettings({
  studio,
  options,
  onManageTaxonomy,
}: {
  studio: ContentStudio;
  options: PostOptions | null;
  onManageTaxonomy?: () => void;
}) {
  const { item, fields, status, actions } = studio;
  const post = fields.post;
  const locked = status.busy || item?.status === "PUBLISHED";
  const otherLocale = post.locale === "zh" ? "en" : "zh";
  return (
    <section className="grid gap-4 border-t border-border pt-5">
      <h2 className="text-xs font-semibold tracking-wide text-muted-foreground">文章</h2>

      <Field label="語言" htmlFor="post-locale">
        <Select
          value={post.locale}
          disabled={locked}
          onValueChange={(value) => fields.updatePost({ locale: value === "en" ? "en" : "zh" })}
        >
          <SelectTrigger id="post-locale" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="zh">中文</SelectItem>
            <SelectItem value="en">English</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      {item && (
        <div className="grid gap-2 rounded-lg bg-muted/60 p-3 text-sm">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Languages className="size-3.5" />
            翻譯版本（共用網址代稱）
          </span>
          {item.translations.length ? (
            item.translations.map((translation) => (
              <button
                key={translation.id}
                type="button"
                onClick={() => void actions.openItem(studio.kind, translation.id)}
                className="flex min-h-10 items-center justify-between gap-2 rounded-md bg-card px-3 text-left hover:bg-accent"
              >
                <span>{localeNames[translation.locale]}版本</span>
                <StatusBadge status={translation.status} />
              </button>
            ))
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={status.busy || status.dirty || status.sourceOpen}
              title={status.dirty ? "請先等待變更儲存" : undefined}
              onClick={() => void actions.translate()}
            >
              <Plus />
              建立{localeNames[otherLocale]}版本
            </Button>
          )}
        </div>
      )}

      <Field label="摘要" htmlFor="post-summary" hint="列表與分享預覽使用；留空時取正文開頭。">
        <Textarea
          id="post-summary"
          value={post.summary}
          maxLength={400}
          rows={3}
          disabled={locked}
          onChange={(event) => fields.updatePost({ summary: event.target.value })}
        />
      </Field>

      <Field
        label="分類"
        htmlFor="post-category"
        hint={
          onManageTaxonomy && (
            <button
              type="button"
              className="underline underline-offset-2"
              onClick={onManageTaxonomy}
            >
              管理分類與系列
            </button>
          )
        }
      >
        <Select
          value={post.categoryId ?? NONE}
          disabled={locked || !options}
          onValueChange={(value) =>
            fields.updatePost({ categoryId: value === NONE ? null : value })
          }
        >
          <SelectTrigger id="post-category" className="w-full">
            <SelectValue placeholder="載入中…" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>未分類</SelectItem>
            {options?.categories.map((category) => (
              <SelectItem key={category.id} value={category.id}>
                {category.nameZh}
                {category.nameEn ? ` · ${category.nameEn}` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-2">
        <Field label="系列" htmlFor="post-series">
          <Select
            value={post.seriesId ?? NONE}
            disabled={locked || !options}
            onValueChange={(value) =>
              fields.updatePost(
                value === NONE
                  ? { seriesId: null, seriesPosition: null }
                  : { seriesId: value, seriesPosition: post.seriesPosition ?? 1 },
              )
            }
          >
            <SelectTrigger id="post-series" className="w-full">
              <SelectValue placeholder="載入中…" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>不屬於系列</SelectItem>
              {options?.series.map((series) => (
                <SelectItem key={series.id} value={series.id}>
                  {series.titleZh}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="第幾篇" htmlFor="post-series-position">
          <Input
            id="post-series-position"
            type="number"
            min={1}
            max={999}
            inputMode="numeric"
            value={post.seriesPosition ?? ""}
            disabled={locked || !post.seriesId}
            onChange={(event) => {
              const value = Number.parseInt(event.target.value, 10);
              fields.updatePost({
                seriesPosition: Number.isFinite(value) && value > 0 ? Math.min(value, 999) : null,
              });
            }}
          />
        </Field>
      </div>

      <Field label="標籤" htmlFor="post-tags" hint="按 Enter 或逗號加入，最多 12 個。">
        <TagInput
          id="post-tags"
          tags={post.tags}
          disabled={locked}
          onChange={(tags) => fields.updatePost({ tags })}
        />
      </Field>

      <Field label="作者" hint="依署名順序排列；可選實驗室成員或外部作者。">
        <AuthorEditor
          authors={post.authors}
          members={options?.members ?? []}
          disabled={locked}
          onChange={(authors) => fields.updatePost({ authors })}
          fallbackNames={item?.authors ?? []}
        />
      </Field>

      <Field label="相關專案與成果" hint="文章會出現在這些成果的公開頁面上。">
        <PublicationPicker
          selected={post.publicationIds}
          publications={options?.publications ?? []}
          disabled={locked}
          onChange={(publicationIds) => fields.updatePost({ publicationIds })}
        />
      </Field>
    </section>
  );
}

function TagInput({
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

function AuthorEditor({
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

function PublicationPicker({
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
