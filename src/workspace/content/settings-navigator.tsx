import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronRight,
  FolderTree,
  Globe2,
  History,
  Languages,
  Layers,
  Link2,
  NotebookText,
  Plus,
  Tags,
  UsersRound,
  BookOpenText,
  Eye,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "../status-badge";
import { formatTaipei } from "../format-date";
import {
  AuthorEditor,
  localeNames,
  PublicationPicker,
  TagInput,
  type PostOptions,
} from "./post-settings";
import { kindPaths, type ContentStudio } from "./use-content-studio";

type View =
  | "slug"
  | "locale"
  | "summary"
  | "category"
  | "series"
  | "tags"
  | "authors"
  | "publications"
  | "page"
  | "history";

const titles: Record<View, string> = {
  slug: "網址",
  locale: "語言",
  summary: "摘要",
  category: "分類",
  series: "系列",
  tags: "標籤",
  authors: "作者",
  publications: "相關專案與成果",
  page: "閱讀權限與導覽",
  history: "操作紀錄",
};
const actionNames: Record<string, string> = {
  create: "建立草稿",
  update: "儲存變更",
  publish: "發布",
  unpublish: "下架",
};

export function publicPath(kind: ContentStudio["kind"], slug: string, locale: "zh" | "en") {
  return `/${kind === "page" ? "zh" : locale}/${kindPaths[kind]}/${slug}`;
}

function Row({
  icon: Icon,
  label,
  value,
  onOpen,
  muted,
}: {
  icon: typeof Globe2;
  label: string;
  value?: ReactNode;
  onOpen: () => void;
  muted?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors hover:bg-muted/70 focus-visible:bg-muted/70 focus-visible:outline-none"
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="shrink-0">{label}</span>
      <span
        className={cn(
          "ml-auto min-w-0 truncate text-right text-[13px]",
          muted ? "text-muted-foreground/70" : "text-muted-foreground",
        )}
      >
        {value}
      </span>
      <ChevronRight
        className="size-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5"
        aria-hidden
      />
    </button>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-1.5">
      <h3 className="px-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
        {title}
      </h3>
      <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
        {children}
      </div>
    </section>
  );
}

/** One radio list that reads like a settings page: tap an option, see the check. */
function Choices<T extends string>({
  value,
  options,
  onChange,
  disabled,
  label,
}: {
  value: T;
  options: { value: T; label: string; hint?: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card"
    >
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            // A settings-style list row; native radios cannot carry this layout.
            // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
            role="radio"
            aria-checked={checked}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors hover:bg-muted/70 disabled:opacity-60"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate">{option.label}</span>
              {option.hint && (
                <span className="block truncate text-xs text-muted-foreground">{option.hint}</span>
              )}
            </span>
            <AnimatePresence initial={false}>
              {checked && (
                <motion.span
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.4, opacity: 0 }}
                  className="grid size-6 place-items-center rounded-full bg-primary text-primary-foreground"
                >
                  <Check className="size-3.5" />
                </motion.span>
              )}
            </AnimatePresence>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Settings as a two-level navigator: a grouped list of summaries, each opening its own page
 * that slides in. The same component fills the desktop panel and the phone sheet.
 */
export function SettingsNavigator({
  studio,
  options,
  onManageTaxonomy,
  formId,
}: {
  studio: ContentStudio;
  options: PostOptions | null;
  onManageTaxonomy: () => void;
  formId: string;
}) {
  const { kind, item, fields, status } = studio;
  const reduced = useReducedMotion();
  const [view, setView] = useState<View | null>(null);
  const [direction, setDirection] = useState(1);
  const locked = status.busy || item?.status === "PUBLISHED";
  const isPost = kind !== "page";
  const post = fields.post;
  const open = (next: View) => {
    setDirection(1);
    setView(next);
  };
  const back = () => {
    setDirection(-1);
    setView(null);
  };

  const category = options?.categories.find((entry) => entry.id === post.categoryId);
  const series = options?.series.find((entry) => entry.id === post.seriesId);
  const memberNames = new Map(options?.members.map((member) => [member.id, member.displayName]));
  const authorNames = post.authors
    .map((author) =>
      author.memberId
        ? (memberNames.get(author.memberId) ??
          item?.authors.find((entry) => entry.memberId === author.memberId)?.displayName ??
          "成員")
        : author.externalName,
    )
    .filter(Boolean)
    .join("、");
  const slugValid = !fields.slug || /^[a-z0-9]+(-[a-z0-9]+)*$/.test(fields.slug);

  const root = (
    <div className="grid gap-5">
      <Group title="發布">
        <div className="flex min-h-12 items-center gap-3 px-3 text-sm">
          <Eye className="size-4 text-muted-foreground" aria-hidden />
          <span>狀態</span>
          <span className="ml-auto">
            <StatusBadge status={item?.status ?? "DRAFT"} />
          </span>
        </div>
        <Row
          icon={Link2}
          label="網址"
          value={
            <span className={cn("font-mono text-xs", !slugValid && "text-destructive")}>
              {fields.slug || "尚未設定"}
            </span>
          }
          muted={!fields.slug}
          onOpen={() => open("slug")}
        />
        {isPost && (
          <Row
            icon={Languages}
            label="語言"
            value={localeNames[post.locale]}
            onOpen={() => open("locale")}
          />
        )}
        {item?.status === "PUBLISHED" && (
          <a
            href={publicPath(item.kind, item.slug, item.locale ?? "zh")}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-12 items-center gap-3 px-3 text-sm transition-colors hover:bg-muted/70"
          >
            <Globe2 className="size-4 text-muted-foreground" aria-hidden />
            查看公開頁面
            <ArrowUpRight className="ml-auto size-4 text-muted-foreground" aria-hidden />
          </a>
        )}
      </Group>

      {isPost && (
        <Group title="文章">
          <Row
            icon={NotebookText}
            label="摘要"
            value={post.summary || "取正文開頭"}
            muted={!post.summary}
            onOpen={() => open("summary")}
          />
          <Row
            icon={FolderTree}
            label="分類"
            value={category?.nameZh ?? "未分類"}
            muted={!category}
            onOpen={() => open("category")}
          />
          <Row
            icon={Layers}
            label="系列"
            value={series ? `${series.titleZh} · 第 ${post.seriesPosition ?? 1} 篇` : "無"}
            muted={!series}
            onOpen={() => open("series")}
          />
          <Row
            icon={Tags}
            label="標籤"
            value={post.tags.length ? post.tags.map((tag) => `#${tag}`).join(" ") : "無"}
            muted={!post.tags.length}
            onOpen={() => open("tags")}
          />
          <Row
            icon={UsersRound}
            label="作者"
            value={authorNames || (item ? "未指定" : "你")}
            onOpen={() => open("authors")}
          />
          <Row
            icon={BookOpenText}
            label="相關成果"
            value={post.publicationIds.length ? `${post.publicationIds.length} 項` : "無"}
            muted={!post.publicationIds.length}
            onOpen={() => open("publications")}
          />
        </Group>
      )}

      {kind === "page" && (
        <Group title="頁面">
          <Row
            icon={Eye}
            label="閱讀權限與導覽"
            value={fields.visibility === "INTERNAL" ? "內部成員" : "公開"}
            onOpen={() => open("page")}
          />
        </Group>
      )}

      {item && (
        <Group title="紀錄">
          <Row
            icon={History}
            label="操作紀錄"
            value={`${item.history.length} 筆`}
            onOpen={() => open("history")}
          />
        </Group>
      )}
    </div>
  );

  const detail = (current: View): ReactNode => {
    switch (current) {
      case "slug":
        return (
          <div className="grid gap-2">
            <Label htmlFor="content-slug">網址代稱</Label>
            <Input
              id="content-slug"
              form={formId}
              value={fields.slug}
              onChange={(event) => {
                fields.setSlug(event.target.value);
                studio.clearNotice();
              }}
              placeholder={
                kind === "page" ? "about-us" : kind === "news" ? "lab-update" : "article-title"
              }
              required
              maxLength={80}
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              disabled={locked}
              aria-invalid={!slugValid}
              className="font-mono text-sm"
            />
            <p className={cn("text-xs", slugValid ? "text-muted-foreground" : "text-destructive")}>
              {slugValid
                ? "只能使用小寫英文、數字與連字號；翻譯版本共用同一個代稱。"
                : "格式不符：請用小寫英文、數字，以單一連字號分隔。"}
            </p>
            <p className="rounded-lg bg-muted/70 px-3 py-2 font-mono text-xs break-all">
              {publicPath(kind, fields.slug || "…", post.locale)}
            </p>
          </div>
        );
      case "locale":
        return (
          <div className="grid gap-3">
            <Choices
              label="文章語言"
              value={post.locale}
              disabled={locked}
              options={[
                { value: "zh", label: "中文" },
                { value: "en", label: "English" },
              ]}
              onChange={(value) => fields.updatePost({ locale: value })}
            />
            <p className="text-xs text-pretty text-muted-foreground">
              這篇內容本身使用的語言。要另外寫一個語言版本，請用標題上方的語言分頁。
            </p>
          </div>
        );
      case "summary":
        return (
          <div className="grid gap-2">
            <Label htmlFor="post-summary">摘要</Label>
            <Textarea
              id="post-summary"
              value={post.summary}
              maxLength={400}
              rows={6}
              disabled={locked}
              onChange={(event) => fields.updatePost({ summary: event.target.value })}
            />
            <p className="flex justify-between text-xs text-muted-foreground">
              <span>列表與分享預覽使用；留空時取正文開頭。</span>
              <span className="tabular-nums">{Array.from(post.summary).length}/400</span>
            </p>
          </div>
        );
      case "category":
        return (
          <div className="grid gap-3">
            <Choices
              label="分類"
              value={post.categoryId ?? ""}
              disabled={locked || !options}
              options={[
                { value: "", label: "未分類" },
                ...(options?.categories.map((entry) => ({
                  value: entry.id,
                  label: entry.nameZh,
                  hint: entry.nameEn ?? undefined,
                })) ?? []),
              ]}
              onChange={(value) => fields.updatePost({ categoryId: value || null })}
            />
            <Button type="button" variant="outline" size="sm" onClick={onManageTaxonomy}>
              <Plus />
              管理分類與系列
            </Button>
          </div>
        );
      case "series":
        return (
          <div className="grid gap-3">
            <Choices
              label="系列"
              value={post.seriesId ?? ""}
              disabled={locked || !options}
              options={[
                { value: "", label: "不屬於系列" },
                ...(options?.series.map((entry) => ({
                  value: entry.id,
                  label: entry.titleZh,
                  hint: `${entry.posts} 篇`,
                })) ?? []),
              ]}
              onChange={(value) =>
                fields.updatePost(
                  value
                    ? { seriesId: value, seriesPosition: post.seriesPosition ?? 1 }
                    : { seriesId: null, seriesPosition: null },
                )
              }
            />
            <AnimatePresence initial={false}>
              {post.seriesId && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-2">
                    <Label htmlFor="post-series-position">這篇是第幾篇</Label>
                    <Input
                      id="post-series-position"
                      type="number"
                      min={1}
                      max={999}
                      inputMode="numeric"
                      value={post.seriesPosition ?? ""}
                      disabled={locked}
                      className="w-20 text-right"
                      onChange={(event) => {
                        const value = Number.parseInt(event.target.value, 10);
                        fields.updatePost({
                          seriesPosition:
                            Number.isFinite(value) && value > 0 ? Math.min(value, 999) : null,
                        });
                      }}
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            <Button type="button" variant="outline" size="sm" onClick={onManageTaxonomy}>
              <Plus />
              管理分類與系列
            </Button>
          </div>
        );
      case "tags":
        return (
          <div className="grid gap-2">
            <TagInput
              id="post-tags"
              tags={post.tags}
              disabled={locked}
              onChange={(tags) => fields.updatePost({ tags })}
            />
            <p className="text-xs text-muted-foreground">按 Enter 或逗號加入，最多 12 個。</p>
          </div>
        );
      case "authors":
        return (
          <div className="grid gap-2">
            <AuthorEditor
              authors={post.authors}
              members={options?.members ?? []}
              disabled={locked}
              onChange={(authors) => fields.updatePost({ authors })}
              fallbackNames={item?.authors ?? []}
            />
            <p className="text-xs text-muted-foreground">
              依署名順序排列；可選實驗室成員或外部作者。
            </p>
          </div>
        );
      case "publications":
        return (
          <div className="grid gap-2">
            <PublicationPicker
              selected={post.publicationIds}
              publications={options?.publications ?? []}
              disabled={locked}
              onChange={(publicationIds) => fields.updatePost({ publicationIds })}
            />
            <p className="text-xs text-muted-foreground">文章會出現在這些成果的公開頁面上。</p>
          </div>
        );
      case "page":
        return (
          <div className="grid gap-4">
            <Choices
              label="閱讀權限"
              value={fields.visibility}
              disabled={locked}
              options={[
                { value: "PUBLIC", label: "公開", hint: "任何人都能閱讀" },
                {
                  value: "INTERNAL",
                  label: "內部成員",
                  hint: "限已登入且綁定成員的帳號，不進搜尋與 sitemap",
                },
              ]}
              onChange={(value) => fields.setVisibility(value)}
            />
            <div className="grid gap-1.5">
              <Label htmlFor="content-nav-label">導覽名稱</Label>
              <Input
                id="content-nav-label"
                form={formId}
                value={fields.navigationLabel}
                maxLength={60}
                placeholder="預設使用頁面標題"
                disabled={locked}
                onChange={(event) => fields.setNavigationLabel(event.target.value)}
              />
            </div>
            <label className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-2 text-sm">
              <span>顯示於{fields.visibility === "PUBLIC" ? "公開導覽" : "管理首頁"}</span>
              <Switch
                checked={fields.showInNavigation}
                disabled={locked}
                onCheckedChange={(checked) => fields.setShowInNavigation(checked)}
              />
            </label>
          </div>
        );
      case "history":
        return (
          <div className="grid gap-3">
            <p className="text-xs text-muted-foreground">
              開啟編輯器時載入的最近紀錄，僅供查閱，不能從此還原舊版本。
            </p>
            <ol className="grid gap-0.5">
              {item?.history.map((event, index) => (
                <motion.li
                  key={event.id}
                  initial={reduced ? false : { opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: Math.min(index, 10) * 0.035, duration: 0.25 }}
                  className="relative grid grid-cols-[20px_1fr] gap-2 py-2 text-[13px]"
                >
                  <span className="relative flex justify-center">
                    <span className="mt-1.5 size-2 rounded-full bg-primary/70 ring-4 ring-primary/10" />
                    {index < (item?.history.length ?? 0) - 1 && (
                      <span className="absolute top-4 bottom-[-12px] w-px bg-border" />
                    )}
                  </span>
                  <span>
                    <strong className="font-medium">
                      {actionNames[event.action] ?? event.action}
                    </strong>
                    <span className="text-muted-foreground">
                      {" "}
                      · v{event.version} · {event.actor}
                    </span>
                    <time
                      dateTime={event.createdAt}
                      className="block text-xs text-muted-foreground"
                    >
                      {formatTaipei(event.createdAt)}
                    </time>
                  </span>
                </motion.li>
              ))}
            </ol>
          </div>
        );
    }
  };

  const offset = reduced ? 0 : 36;
  return (
    <div className="relative overflow-hidden">
      <AnimatePresence initial={false} mode="popLayout" custom={direction}>
        <motion.div
          key={view ?? "root"}
          custom={direction}
          initial={{ opacity: 0, x: direction * offset }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -direction * offset }}
          transition={{ type: "spring", stiffness: 420, damping: 38 }}
        >
          {view ? (
            <div className="grid gap-4">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={back}
                  aria-label="返回設定"
                >
                  <ArrowLeft />
                </Button>
                <h3 className="text-sm font-semibold">{titles[view]}</h3>
              </div>
              {detail(view)}
            </div>
          ) : (
            root
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/**
 * Language versions above the title: the current language is selected; the other opens its
 * draft, or starts one from this post.
 */
export function LanguageTabs({ studio }: { studio: ContentStudio }) {
  const { item, fields, status, actions } = studio;
  if (!item || studio.kind === "page") return null;
  const current = fields.post.locale;
  const versions = (["zh", "en"] as const).map((locale) => ({
    locale,
    translation: item.translations.find((entry) => entry.locale === locale),
  }));
  return (
    <div
      role="tablist"
      aria-label="語言版本"
      className="relative mb-5 inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 p-1"
    >
      {versions.map(({ locale, translation }) => {
        const selected = locale === current;
        const missing = !selected && !translation;
        return (
          <button
            key={locale}
            type="button"
            role="tab"
            aria-selected={selected}
            disabled={!selected && (status.busy || status.dirty || status.sourceOpen)}
            title={!selected && status.dirty ? "請先等待變更儲存" : undefined}
            onClick={() => {
              if (selected) return;
              if (translation) void actions.openItem(studio.kind, translation.id);
              else void actions.translate();
            }}
            className={cn(
              "relative flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] transition-colors disabled:opacity-50",
              selected ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {selected && (
              <motion.span
                layoutId="language-tab-pill"
                className="absolute inset-0 rounded-full bg-primary"
                transition={{ type: "spring", stiffness: 420, damping: 36 }}
              />
            )}
            <span className="relative flex items-center gap-1.5">
              {missing && <Plus className="size-3.5" aria-hidden />}
              {localeNames[locale]}
              {!selected && translation && (
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    translation.status === "PUBLISHED" ? "bg-success" : "bg-warning",
                  )}
                  aria-label={translation.status === "PUBLISHED" ? "已發布" : "草稿"}
                />
              )}
              {missing && <span className="sr-only">（建立翻譯版本）</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
