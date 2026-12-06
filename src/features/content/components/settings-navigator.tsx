import {
  ArrowUpRight,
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
import { Button } from "@ncku-hsulab/ui/button";
import { Input } from "@ncku-hsulab/ui/input";
import { Label } from "@ncku-hsulab/ui/label";
import { Textarea } from "@ncku-hsulab/ui/textarea";
import { StatusBadge } from "@/features/workspace/components/status-badge";
import { formatTaipei } from "@/features/workspace/lib/format-date";
import {
  SettingsChoices as Choices,
  SettingsGroup as Group,
  SettingsRow as Row,
  SettingsStack,
  useSettingsStack,
} from "@/features/workspace/components/settings-stack";
import {
  AuthorEditor,
  localeNames,
  PublicationPicker,
  TagInput,
  type PostOptions,
} from "./post-settings";
import {
  kindNames,
  kindPaths,
  type ContentStudio,
} from "@/features/content/hooks/use-content-studio";
import { menuPositionMax } from "@/features/site/lib/menu-pages";

const placementNames = { MAIN: "主選單", GROUP: "活動與專頁" } as const;

export type SettingsView =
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

const titles: Record<SettingsView, string> = {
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
  revise: "儲存變更（未發布）",
  publish: "發布",
  "publish-update": "發布更新",
  discard: "捨棄變更",
  unpublish: "下架",
};

export function publicPath(kind: ContentStudio["kind"], slug: string, locale: "zh" | "en") {
  return `/${kind === "page" ? "zh" : locale}/${kindPaths[kind]}/${slug}`;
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
  onClose,
  footer,
  request,
}: {
  /** A property row asked for this page: open it, or start on it when mounting. */
  request?: { view: SettingsView | null; n: number };
  studio: ContentStudio;
  options: PostOptions | null;
  /** Omitted for members, who may choose categories and series but not manage them. */
  onManageTaxonomy?: () => void;
  formId: string;
  onClose?: () => void;
  footer?: ReactNode;
}) {
  const { kind, item, fields, status } = studio;
  const reduced = useReducedMotion();
  const stack = useSettingsStack<SettingsView>(request?.view ?? null);
  const [seen, setSeen] = useState(request?.n);
  if (request && request.n !== seen) {
    setSeen(request.n);
    if (request.view) stack.open(request.view);
    else stack.back();
  }
  const open = stack.open;
  const locked = status.busy;
  const published = item?.published ?? null;
  const changes = item?.status === "PUBLISHED" && (item.revision !== null || status.dirty);
  const isPost = kind !== "page";
  const post = fields.post;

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
            <StatusBadge status={item?.status ?? "DRAFT"} changes={changes} />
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
        {item && published && (
          <a
            href={publicPath(item.kind, published.slug, published.locale ?? "zh")}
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
            onOpen={() => open("summary")}
          />
          <Row
            icon={FolderTree}
            label="分類"
            value={category?.nameZh ?? "未分類"}
            onOpen={() => open("category")}
          />
          <Row
            icon={Layers}
            label="系列"
            value={series ? `${series.titleZh} · 第 ${post.seriesPosition ?? 1} 篇` : "無"}
            onOpen={() => open("series")}
          />
          <Row
            icon={Tags}
            label="標籤"
            value={post.tags.length ? post.tags.map((tag) => `#${tag}`).join(" ") : "無"}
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
            onOpen={() => open("publications")}
          />
        </Group>
      )}

      {kind === "page" && (
        <Group title="頁面">
          <Row
            icon={Eye}
            label="閱讀權限與導覽"
            value={`${fields.visibility === "INTERNAL" ? "內部成員" : "公開"} · ${
              fields.menuPlacement === "NONE"
                ? "不在選單"
                : fields.visibility === "INTERNAL"
                  ? "管理首頁"
                  : placementNames[fields.menuPlacement]
            }`}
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

  const detail = (current: SettingsView): ReactNode => {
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
            {published && fields.slug !== published.slug && (
              <p className="text-xs text-pretty text-muted-foreground">
                發布更新後改用這個網址，舊網址會轉過來。
              </p>
            )}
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
            <Label htmlFor="post-summary" className="sr-only">
              摘要
            </Label>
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
            {onManageTaxonomy && (
              <Button type="button" variant="outline" size="sm" onClick={onManageTaxonomy}>
                <Plus />
                管理分類與系列
              </Button>
            )}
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
            {onManageTaxonomy && (
              <Button type="button" variant="outline" size="sm" onClick={onManageTaxonomy}>
                <Plus />
                管理分類與系列
              </Button>
            )}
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
              lockedMemberId={studio.viewer?.level === "member" ? studio.viewer.memberId : null}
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
            {fields.visibility === "PUBLIC" ? (
              <Choices
                label="選單位置"
                value={fields.menuPlacement}
                disabled={locked}
                options={[
                  { value: "NONE", label: "不顯示", hint: "仍可由網址與搜尋開啟" },
                  { value: "MAIN", label: "主選單", hint: "排在「成員」之後，與主要區段同層" },
                  { value: "GROUP", label: "「活動與專頁」群組", hint: "收在選單的展開群組裡" },
                ]}
                onChange={(value) => fields.setMenuPlacement(value)}
              />
            ) : (
              <Choices
                label="管理首頁"
                value={fields.menuPlacement === "NONE" ? "NONE" : "GROUP"}
                disabled={locked}
                options={[
                  { value: "NONE", label: "不顯示" },
                  { value: "GROUP", label: "顯示於管理首頁", hint: "成員登入後在總覽看到" },
                ]}
                onChange={(value) => fields.setMenuPlacement(value)}
              />
            )}
            <AnimatePresence initial={false}>
              {fields.menuPlacement !== "NONE" && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-2">
                    <span className="grid gap-0.5">
                      <Label htmlFor="content-menu-position">排列順序</Label>
                      <span className="text-xs text-muted-foreground">
                        數字小的在前；相同時依名稱排列
                      </span>
                    </span>
                    <Input
                      id="content-menu-position"
                      type="number"
                      min={0}
                      max={menuPositionMax}
                      inputMode="numeric"
                      value={fields.menuPosition}
                      disabled={locked}
                      className="w-20 text-right"
                      onChange={(event) => {
                        const value = Number.parseInt(event.target.value, 10);
                        fields.setMenuPosition(
                          Number.isFinite(value) && value > 0
                            ? Math.min(value, menuPositionMax)
                            : 0,
                        );
                      }}
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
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

  return (
    <SettingsStack
      title={`${kindNames[kind]}設定`}
      titles={titles}
      view={stack.view}
      direction={stack.direction}
      onBack={stack.back}
      onClose={onClose}
      root={root}
      detail={detail}
      footer={footer}
    />
  );
}
