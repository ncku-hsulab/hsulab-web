import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@ncku-hsulab/ui/button";
import { useSheetSide } from "@ncku-hsulab/ui/edit-sheet";
import { Input } from "@ncku-hsulab/ui/input";
import { FieldRow, insetControl, Row, Section } from "@ncku-hsulab/ui/list";
import { PageState, useDelayedPending } from "@ncku-hsulab/ui/loading";
import { ListSkeleton } from "@ncku-hsulab/ui/skeleton";
import { Segmented, segmentedPanelId } from "@ncku-hsulab/ui/segmented";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@ncku-hsulab/ui/sheet";
import { Textarea } from "@ncku-hsulab/ui/textarea";
import {
  changePostTaxonomy,
  getPostOptions,
} from "@/features/content/server/post-taxonomy.functions";
import { DeletionWizard } from "@/features/workspace/components/deletion-wizard";
import type { PostOptions } from "./post-settings";
import { ValueText } from "@ncku-hsulab/ui/value-text";

const errors: Record<string, string> = {
  FORBIDDEN: "登入或管理權限已失效，請重新登入。",
  INVALID: "欄位格式不符：代稱只能用小寫英文、數字與連字號。",
  DUPLICATE_SLUG: "已有相同代稱，請換一個。",
  CONFLICT: "資料已變更或同時被使用，請重新讀取分類與系列後再試。",
  UNAVAILABLE: "暫時無法完成操作，請稍後再試。",
};

type Category = PostOptions["categories"][number];
type Series = PostOptions["series"][number];
type Tab = "categories" | "series";

/** Admin-maintained categories and series shared by blog and news. */
export function TaxonomyManager({
  open,
  onOpenChange,
  options,
  onChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  options: PostOptions | null;
  onChanged: () => Promise<void>;
}) {
  const side = useSheetSide();
  const [tab, setTab] = useState<Tab>("categories");
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={side} className="gap-0">
        <SheetHeader className="gap-3 px-5 pt-5 pb-3 sm:px-6 sm:pt-6">
          <SheetTitle className="pr-10 text-[19px] leading-snug">分類與系列</SheetTitle>
          <SheetDescription className="sr-only">
            部落格與消息共用。中文名稱必填；英文名稱留空時，英文網站顯示中文。
          </SheetDescription>
          <Segmented
            label="分類與系列"
            kind="tabs"
            id="taxonomy"
            stretch
            value={tab}
            options={[
              { value: "categories", label: "分類" },
              { value: "series", label: "系列" },
            ]}
            onChange={setTab}
          />
        </SheetHeader>
        <div
          id={segmentedPanelId("taxonomy", tab)}
          role="tabpanel"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1 pb-6 sm:px-6"
        >
          <PageState
            status={options ? "ready" : "loading"}
            skeleton={<ListSkeleton variant="plain" rows={3} />}
          >
            {!options ? null : tab === "categories" ? (
              <>
                {options.categories.length > 0 && (
                  <Section label="分類" footer="英文名稱留空時，英文網站顯示中文。">
                    {options.categories.map((category) => (
                      <CategoryRow key={category.id} category={category} onChanged={onChanged} />
                    ))}
                  </Section>
                )}
                <CategoryForm onChanged={onChanged} />
              </>
            ) : (
              <>
                {options.series.length > 0 && (
                  <Section label="系列">
                    {options.series.map((series) => (
                      <SeriesRow key={series.id} series={series} onChanged={onChanged} />
                    ))}
                  </Section>
                )}
                <SeriesForm onChanged={onChanged} />
              </>
            )}
          </PageState>
        </div>
      </SheetContent>
    </Sheet>
  );
}

async function run(data: Parameters<typeof changePostTaxonomy>[0]["data"], success: string) {
  try {
    const result = await changePostTaxonomy({ data });
    if (!result.ok) {
      toast.error(errors[result.error] ?? errors.UNAVAILABLE);
      return false;
    }
    toast.success(success);
    return true;
  } catch {
    toast.error(errors.UNAVAILABLE);
    return false;
  }
}

function RowShell({
  title,
  subtitle,
  count,
  onEdit,
  deletion,
}: {
  title: string;
  subtitle: string;
  count: number;
  onEdit: () => void;
  deletion: ReactNode;
}) {
  return (
    <Row
      label={title}
      detail={
        <ValueText truncate="middle" mono reveal={false} className="text-[12px]">
          {subtitle}
        </ValueText>
      }
      value={<span className="tabular-nums">{count} 篇</span>}
      trailing={
        <span className="-my-1 flex items-center">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="rounded-full text-muted-foreground"
            aria-label={`編輯 ${title}`}
            onClick={onEdit}
          >
            <Pencil />
          </Button>
          {deletion}
        </span>
      }
    />
  );
}

function CategoryRow({
  category,
  onChanged,
}: {
  category: Category;
  onChanged: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <li>
        <CategoryForm
          category={category}
          onChanged={async () => {
            setEditing(false);
            await onChanged();
          }}
          onCancel={() => setEditing(false)}
        />
      </li>
    );
  return (
    <RowShell
      title={category.nameEn ? `${category.nameZh} · ${category.nameEn}` : category.nameZh}
      subtitle={`/${category.slug}`}
      count={category.posts}
      onEdit={() => setEditing(true)}
      deletion={
        <TaxonomyDeletion
          kind="category"
          id={category.id}
          name={category.nameZh}
          onChanged={onChanged}
        />
      }
    />
  );
}

function SeriesRow({ series, onChanged }: { series: Series; onChanged: () => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <li>
        <SeriesForm
          series={series}
          onChanged={async () => {
            setEditing(false);
            await onChanged();
          }}
          onCancel={() => setEditing(false)}
        />
      </li>
    );
  return (
    <RowShell
      title={series.titleZh}
      subtitle={`/${series.slug}`}
      count={series.posts}
      onEdit={() => setEditing(true)}
      deletion={
        <TaxonomyDeletion
          kind="series"
          id={series.id}
          name={series.titleZh}
          onChanged={onChanged}
        />
      }
    />
  );
}

/**
 * A new item: its own group under the list. Editing one: the fields in place of its row (inside
 * the list's group already).
 */
function FormShell({
  onSubmit,
  busy,
  editing,
  caption,
  onCancel,
  children,
}: {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  busy: boolean;
  editing: boolean;
  caption: string;
  onCancel?: () => void;
  children: ReactNode;
}) {
  // ＋ gives way to the Button's spinner only when that appears (300 ms).
  const slow = useDelayedPending(busy);
  return (
    <form
      onSubmit={(event) => {
        // The sheet sits inside the editor's form in React's tree: keep the submit here.
        event.stopPropagation();
        // Enter in a field while a save runs: nothing (the button refuses presses itself).
        if (busy) return event.preventDefault();
        onSubmit(event);
      }}
      className={editing ? "bg-muted/40" : undefined}
    >
      {editing ? (
        <ul aria-label={caption}>{children}</ul>
      ) : (
        <Section caption={caption}>{children}</Section>
      )}
      <div className="flex justify-end gap-2 px-4 py-2">
        {onCancel && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="rounded-full"
            onClick={onCancel}
          >
            取消
          </Button>
        )}
        <Button type="submit" size="sm" className="rounded-full" pending={busy}>
          {!slow && !editing && <Plus />}
          {editing ? "儲存" : "新增"}
        </Button>
      </div>
    </form>
  );
}

function TextField({
  id,
  label,
  value,
  onChange,
  required,
  mono,
  maxLength,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  mono?: boolean;
  maxLength: number;
  placeholder?: string;
}) {
  return (
    <FieldRow id={id} label={label}>
      <Input
        id={id}
        value={value}
        required={required}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className={mono ? `${insetControl} font-mono text-[14px]` : insetControl}
        {...(mono ? { pattern: "[a-z0-9]+(-[a-z0-9]+)*" } : {})}
      />
    </FieldRow>
  );
}

function TextAreaField({
  id,
  label,
  value,
  onChange,
  maxLength,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
}) {
  return (
    <FieldRow id={id} label={label} stacked>
      <Textarea
        id={id}
        rows={2}
        maxLength={maxLength}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-16 resize-none border-0 bg-transparent px-0 shadow-none"
      />
    </FieldRow>
  );
}

function CategoryForm({
  category,
  onChanged,
  onCancel,
}: {
  category?: Category;
  onChanged: () => Promise<void>;
  onCancel?: () => void;
}) {
  const [slug, setSlug] = useState(category?.slug ?? "");
  const [nameZh, setNameZh] = useState(category?.nameZh ?? "");
  const [nameEn, setNameEn] = useState(category?.nameEn ?? "");
  const [position, setPosition] = useState(String(category?.position ?? 0));
  const [busy, setBusy] = useState(false);
  const prefix = category ? `category-${category.id}` : "category-new";
  return (
    <FormShell
      busy={busy}
      editing={Boolean(category)}
      caption={category ? `編輯分類` : "新增分類"}
      onCancel={onCancel}
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        const fields = {
          slug,
          nameZh,
          nameEn: nameEn || null,
          position: Math.max(0, Math.min(999, Number.parseInt(position, 10) || 0)),
        };
        const ok = await run(
          category
            ? { action: "update-category", id: category.id, ...fields }
            : { action: "create-category", ...fields },
          category ? "分類已更新。" : "分類已新增。",
        );
        setBusy(false);
        if (!ok) return;
        if (!category) {
          setSlug("");
          setNameZh("");
          setNameEn("");
          setPosition("0");
        }
        await onChanged();
      }}
    >
      <TextField
        id={`${prefix}-zh`}
        label="中文名稱"
        value={nameZh}
        onChange={setNameZh}
        required
        maxLength={40}
        placeholder="研究札記"
      />
      <TextField
        id={`${prefix}-en`}
        label="英文名稱"
        value={nameEn}
        onChange={setNameEn}
        maxLength={60}
        placeholder="Research notes"
      />
      <TextField
        id={`${prefix}-slug`}
        label="網址代稱"
        value={slug}
        onChange={setSlug}
        required
        mono
        maxLength={60}
        placeholder="research-notes"
      />
      <TextField
        id={`${prefix}-position`}
        label="排序"
        value={position}
        onChange={setPosition}
        maxLength={3}
      />
    </FormShell>
  );
}

function SeriesForm({
  series,
  onChanged,
  onCancel,
}: {
  series?: Series;
  onChanged: () => Promise<void>;
  onCancel?: () => void;
}) {
  const [slug, setSlug] = useState(series?.slug ?? "");
  const [titleZh, setTitleZh] = useState(series?.titleZh ?? "");
  const [titleEn, setTitleEn] = useState(series?.titleEn ?? "");
  const [descriptionZh, setDescriptionZh] = useState(series?.descriptionZh ?? "");
  const [descriptionEn, setDescriptionEn] = useState(series?.descriptionEn ?? "");
  const [busy, setBusy] = useState(false);
  const prefix = series ? `series-${series.id}` : "series-new";
  return (
    <FormShell
      busy={busy}
      editing={Boolean(series)}
      caption={series ? `編輯系列` : "新增系列"}
      onCancel={onCancel}
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        const fields = {
          slug,
          titleZh,
          titleEn: titleEn || null,
          descriptionZh: descriptionZh || null,
          descriptionEn: descriptionEn || null,
        };
        const ok = await run(
          series
            ? { action: "update-series", id: series.id, ...fields }
            : { action: "create-series", ...fields },
          series ? "系列已更新。" : "系列已新增。",
        );
        setBusy(false);
        if (!ok) return;
        if (!series) {
          setSlug("");
          setTitleZh("");
          setTitleEn("");
          setDescriptionZh("");
          setDescriptionEn("");
        }
        await onChanged();
      }}
    >
      <TextField
        id={`${prefix}-zh`}
        label="中文標題"
        value={titleZh}
        onChange={setTitleZh}
        required
        maxLength={80}
      />
      <TextField
        id={`${prefix}-en`}
        label="英文標題"
        value={titleEn}
        onChange={setTitleEn}
        maxLength={120}
      />
      <TextField
        id={`${prefix}-slug`}
        label="網址代稱"
        value={slug}
        onChange={setSlug}
        required
        mono
        maxLength={60}
      />
      <TextAreaField
        id={`${prefix}-desc-zh`}
        label="中文簡介"
        maxLength={400}
        value={descriptionZh}
        onChange={setDescriptionZh}
      />
      <TextAreaField
        id={`${prefix}-desc-en`}
        label="英文簡介"
        maxLength={600}
        value={descriptionEn}
        onChange={setDescriptionEn}
      />
    </FormShell>
  );
}

/**
 * Deleting a category or series is never blocked: the posts using it become uncategorized or
 * leave the series. Unused labels get one confirmation; used ones show the count and a hold.
 */
function TaxonomyDeletion({
  kind,
  id,
  name,
  onChanged,
}: {
  kind: "category" | "series";
  id: string;
  name: string;
  onChanged: () => Promise<void>;
}) {
  const noun = kind === "category" ? "分類" : "系列";
  return (
    <DeletionWizard
      load={async () => {
        const options = await getPostOptions();
        if (options.state !== "ready") return { ok: false };
        const list: { id: string; posts: number }[] =
          kind === "category" ? options.categories : options.series;
        const current = list.find((entry) => entry.id === id);
        if (!current) return { ok: false };
        const posts = current.posts;
        return {
          ok: true,
          plan: {
            title: name,
            // The reviewed post count travels as the version; the server refuses another count.
            version: posts,
            level: posts > 0 ? "hold" : "confirm",
            removed: [`${noun}「${name}」`],
            changed: posts
              ? [
                  kind === "category"
                    ? `${posts} 篇文章改為未分類`
                    : `${posts} 篇文章離開這個系列，系列順序一併清除`,
                ]
              : [],
            kept: ["文章本身與它們的其他設定"],
          },
        };
      }}
      execute={async (_, plan) => {
        const result = await changePostTaxonomy({
          data: { action: `delete-${kind}`, id, expectedPosts: plan.version },
        });
        if (result.ok) {
          toast.success(`已刪除${noun}「${name}」。`);
          return { ok: true };
        }
        if (result.error === "CONFLICT") return { ok: false };
        throw new Error(result.error);
      }}
      onComplete={onChanged}
      trigger={
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="rounded-full text-muted-foreground"
          aria-label={`刪除${noun} ${name}`}
        >
          <Trash2 />
        </Button>
      }
    />
  );
}
