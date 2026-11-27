import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { changePostTaxonomy } from "@/features/content/server/post-taxonomy.functions";
import { useConfirm } from "@/features/workspace/components/confirm";
import type { PostOptions } from "./post-settings";

const errors: Record<string, string> = {
  FORBIDDEN: "登入或管理權限已失效，請重新登入。",
  INVALID: "欄位格式不符：代稱只能用小寫英文、數字與連字號。",
  DUPLICATE_SLUG: "已有相同代稱，請換一個。",
  IN_USE: "仍有文章使用這個項目；請先把文章改到其他分類或系列。",
  CONFLICT: "資料已變更或同時被使用，請重新讀取分類與系列後再試。",
  UNAVAILABLE: "暫時無法完成操作，請稍後再試。",
};

type Category = PostOptions["categories"][number];
type Series = PostOptions["series"][number];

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
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-[min(28rem,100vw)] gap-0 overflow-y-auto">
        <SheetHeader>
          <SheetTitle>分類與系列</SheetTitle>
          <SheetDescription>
            部落格與消息共用。中文名稱必填；英文名稱留空時，英文網站顯示中文。
          </SheetDescription>
        </SheetHeader>
        <Tabs defaultValue="categories" className="px-4 pb-8">
          <TabsList className="w-full">
            <TabsTrigger value="categories">分類</TabsTrigger>
            <TabsTrigger value="series">系列</TabsTrigger>
          </TabsList>
          <TabsContent value="categories" className="mt-4 grid gap-3">
            {!options ? (
              <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />
            ) : (
              <>
                {options.categories.map((category) => (
                  <CategoryRow key={category.id} category={category} onChanged={onChanged} />
                ))}
                <CategoryForm onChanged={onChanged} />
              </>
            )}
          </TabsContent>
          <TabsContent value="series" className="mt-4 grid gap-3">
            {!options ? (
              <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />
            ) : (
              <>
                {options.series.map((series) => (
                  <SeriesRow key={series.id} series={series} onChanged={onChanged} />
                ))}
                <SeriesForm onChanged={onChanged} />
              </>
            )}
          </TabsContent>
        </Tabs>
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
  onDelete,
}: {
  title: string;
  subtitle: string;
  count: number;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-border px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{title}</p>
        <p className="truncate font-mono text-xs text-muted-foreground">{subtitle}</p>
      </div>
      <span className="text-xs text-muted-foreground tabular-nums">{count} 篇</span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8"
        aria-label={`編輯 ${title}`}
        onClick={onEdit}
      >
        <Pencil />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8"
        aria-label={`刪除 ${title}`}
        disabled={count > 0}
        title={count > 0 ? "仍有文章使用" : undefined}
        onClick={onDelete}
      >
        <Trash2 />
      </Button>
    </div>
  );
}

function CategoryRow({
  category,
  onChanged,
}: {
  category: Category;
  onChanged: () => Promise<void>;
}) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <CategoryForm
        category={category}
        onChanged={async () => {
          setEditing(false);
          await onChanged();
        }}
        onCancel={() => setEditing(false)}
      />
    );
  return (
    <RowShell
      title={category.nameEn ? `${category.nameZh} · ${category.nameEn}` : category.nameZh}
      subtitle={`/${category.slug}`}
      count={category.posts}
      onEdit={() => setEditing(true)}
      onDelete={async () => {
        if (
          (await confirm("目前沒有文章使用它，刪除後無法復原。", {
            title: `刪除分類「${category.nameZh}」？`,
            confirmLabel: "刪除分類",
            destructive: true,
          })) &&
          (await run({ action: "delete-category", id: category.id }, "分類已刪除。"))
        )
          await onChanged();
      }}
    />
  );
}

function SeriesRow({ series, onChanged }: { series: Series; onChanged: () => Promise<void> }) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <SeriesForm
        series={series}
        onChanged={async () => {
          setEditing(false);
          await onChanged();
        }}
        onCancel={() => setEditing(false)}
      />
    );
  return (
    <RowShell
      title={series.titleZh}
      subtitle={`/${series.slug}`}
      count={series.posts}
      onEdit={() => setEditing(true)}
      onDelete={async () => {
        if (
          (await confirm("目前沒有文章使用它，刪除後無法復原。", {
            title: `刪除系列「${series.titleZh}」？`,
            confirmLabel: "刪除系列",
            destructive: true,
          })) &&
          (await run({ action: "delete-series", id: series.id }, "系列已刪除。"))
        )
          await onChanged();
      }}
    />
  );
}

function FormShell({
  onSubmit,
  busy,
  editing,
  onCancel,
  children,
}: {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  busy: boolean;
  editing: boolean;
  onCancel?: () => void;
  children: React.ReactNode;
}) {
  return (
    <form
      onSubmit={onSubmit}
      className="grid gap-3 rounded-lg border border-dashed border-border bg-muted/40 p-3"
    >
      {children}
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            取消
          </Button>
        )}
        <Button type="submit" size="sm" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : editing ? null : <Plus />}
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
    <div className="grid gap-1">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      <Input
        id={id}
        value={value}
        required={required}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className={mono ? "h-9 font-mono text-sm" : "h-9"}
        {...(mono ? { pattern: "[a-z0-9]+(-[a-z0-9]+)*" } : {})}
      />
    </div>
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
      <div className="grid grid-cols-2 gap-2">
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
      </div>
      <div className="grid grid-cols-[1fr_5rem] gap-2">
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
      </div>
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
      <div className="grid gap-1">
        <Label htmlFor={`${prefix}-desc-zh`} className="text-xs">
          中文簡介
        </Label>
        <Textarea
          id={`${prefix}-desc-zh`}
          rows={2}
          maxLength={400}
          value={descriptionZh}
          onChange={(event) => setDescriptionZh(event.target.value)}
        />
      </div>
      <div className="grid gap-1">
        <Label htmlFor={`${prefix}-desc-en`} className="text-xs">
          英文簡介
        </Label>
        <Textarea
          id={`${prefix}-desc-en`}
          rows={2}
          maxLength={600}
          value={descriptionEn}
          onChange={(event) => setDescriptionEn(event.target.value)}
        />
      </div>
    </FormShell>
  );
}
