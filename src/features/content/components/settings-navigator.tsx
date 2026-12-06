import {
  BookOpenText,
  ChevronLeft,
  FolderTree,
  Globe2,
  History,
  Languages,
  Layers,
  Link2,
  NotebookText,
  Tags,
  UsersRound,
  Eye,
  X,
} from "lucide-react";
import { AnimatePresence, m, useReducedMotion, type Variants } from "motion/react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChoiceRows } from "@ncku-hsulab/ui/choice-rows";
import { Input } from "@ncku-hsulab/ui/input";
import {
  ActionRow,
  FieldRow,
  Footnote,
  insetControl,
  NavigationRow,
  Section,
  ValueRow,
} from "@ncku-hsulab/ui/list";
import { NumberInput, wholeNumber } from "@ncku-hsulab/ui/number-input";
import { StatusText } from "@ncku-hsulab/ui/status-text";
import { Textarea } from "@ncku-hsulab/ui/textarea";
import { cn } from "@/lib/utils";
import { formatTaipei } from "@/features/workspace/lib/format-date";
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
import { contentState } from "@/features/content/lib/content-state";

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
  publications: "相關成果",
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
 * The editor's settings, iOS Settings style: grouped rows with their values, each opening its
 * own page that slides in. The same component fills the desktop panel and the phone sheet.
 */
export function SettingsNavigator({
  studio,
  options,
  onManageTaxonomy,
  formId,
  onClose,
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
}) {
  const { kind, item, fields, status } = studio;
  const [stack, setStack] = useState<{ view: SettingsView | null; direction: 1 | -1 }>({
    view: request?.view ?? null,
    direction: 1,
  });
  const open = (view: SettingsView) => setStack({ view, direction: 1 });
  const back = () => setStack({ view: null, direction: -1 });
  const [seen, setSeen] = useState(request?.n);
  if (request && request.n !== seen) {
    setSeen(request.n);
    setStack(request.view ? { view: request.view, direction: 1 } : { view: null, direction: -1 });
  }
  const locked = status.busy;
  const published = item?.published ?? null;
  const changes = item?.status === "PUBLISHED" && (item.revision !== null || status.dirty);
  const state = contentState(item?.status, changes);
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
  const manage = onManageTaxonomy && (
    <ActionRow label="管理分類與系列" icon={FolderTree} onClick={onManageTaxonomy} />
  );

  const root = (
    <>
      <Section caption="發布">
        <ValueRow
          icon={Eye}
          label="狀態"
          value={<StatusText label={state.label} tone={state.tone} />}
        />
        <NavigationRow
          icon={Link2}
          title="網址"
          value={
            <span className={cn("font-mono text-[12px]", !slugValid && "text-destructive")}>
              {fields.slug || "尚未設定"}
            </span>
          }
          onClick={() => open("slug")}
        />
        {isPost && (
          <NavigationRow
            icon={Languages}
            title="語言"
            value={localeNames[post.locale]}
            onClick={() => open("locale")}
          />
        )}
        {item && published && (
          <NavigationRow
            icon={Globe2}
            title="查看公開頁面"
            href={publicPath(item.kind, published.slug, published.locale ?? "zh")}
            external
          />
        )}
      </Section>

      {isPost && (
        <Section caption="文章">
          <NavigationRow
            icon={NotebookText}
            title="摘要"
            value={<span className="line-clamp-1">{post.summary || "取正文開頭"}</span>}
            onClick={() => open("summary")}
          />
          <NavigationRow
            icon={FolderTree}
            title="分類"
            value={category?.nameZh ?? "未分類"}
            onClick={() => open("category")}
          />
          <NavigationRow
            icon={Layers}
            title="系列"
            value={series ? `${series.titleZh} · 第 ${post.seriesPosition ?? 1} 篇` : "無"}
            onClick={() => open("series")}
          />
          <NavigationRow
            icon={Tags}
            title="標籤"
            value={
              <span className="line-clamp-1">
                {post.tags.length ? post.tags.map((tag) => `#${tag}`).join(" ") : "無"}
              </span>
            }
            onClick={() => open("tags")}
          />
          <NavigationRow
            icon={UsersRound}
            title="作者"
            value={<span className="line-clamp-1">{authorNames || (item ? "未指定" : "你")}</span>}
            onClick={() => open("authors")}
          />
          <NavigationRow
            icon={BookOpenText}
            title="相關成果"
            value={post.publicationIds.length ? `${post.publicationIds.length} 項` : "無"}
            onClick={() => open("publications")}
          />
        </Section>
      )}

      {kind === "page" && (
        <Section caption="頁面">
          <NavigationRow
            icon={Eye}
            title="閱讀權限與導覽"
            value={`${fields.visibility === "INTERNAL" ? "內部成員" : "公開"} · ${
              fields.menuPlacement === "NONE"
                ? "不在選單"
                : fields.visibility === "INTERNAL"
                  ? "管理首頁"
                  : placementNames[fields.menuPlacement]
            }`}
            onClick={() => open("page")}
          />
        </Section>
      )}

      {item && (
        <Section caption="紀錄">
          <NavigationRow
            icon={History}
            title="操作紀錄"
            value={`${item.history.length} 筆`}
            onClick={() => open("history")}
          />
        </Section>
      )}
    </>
  );

  const detail = (current: SettingsView): ReactNode => {
    switch (current) {
      case "slug":
        return (
          <>
            <Section
              label="網址代稱"
              footer={
                slugValid
                  ? "小寫英文、數字與連字號；翻譯版本共用同一個代稱。"
                  : "格式不符：請用小寫英文、數字，以單一連字號分隔。"
              }
            >
              <FieldRow id="content-slug" label="代稱" stacked>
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
                  className={cn(insetControl, "font-mono text-[14px]")}
                />
              </FieldRow>
            </Section>
            <Section
              caption="公開網址"
              footer={
                published && fields.slug !== published.slug
                  ? "發布更新後改用這個網址，舊網址會轉過來。"
                  : undefined
              }
            >
              <ValueRow
                label={
                  <span data-selectable className="font-mono text-[13px] break-all">
                    {publicPath(kind, fields.slug || "…", post.locale)}
                  </span>
                }
              />
            </Section>
          </>
        );
      case "locale":
        return (
          <Section label="文章語言" footer="要另外寫一個語言版本，用標題上方的語言切換。">
            <ChoiceRows
              name="post-locale"
              value={post.locale}
              options={[
                { value: "zh", label: "中文", disabled: locked },
                { value: "en", label: "English", disabled: locked },
              ]}
              onChange={(value) => fields.updatePost({ locale: value })}
            />
          </Section>
        );
      case "summary":
        return (
          <Section
            label="摘要"
            footer={
              <span className="flex justify-between gap-3">
                <span>列表與分享預覽使用；留空時取正文開頭。</span>
                <span className="tabular-nums">{Array.from(post.summary).length}/400</span>
              </span>
            }
          >
            <li className="px-4 py-2">
              <Textarea
                id="post-summary"
                aria-label="摘要"
                value={post.summary}
                maxLength={400}
                rows={6}
                disabled={locked}
                className="min-h-32 resize-none border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
                onChange={(event) => fields.updatePost({ summary: event.target.value })}
              />
            </li>
          </Section>
        );
      case "category":
        return (
          <>
            <Section label="分類">
              <ChoiceRows
                name="post-category"
                value={post.categoryId ?? ""}
                options={[
                  { value: "", label: "未分類", disabled: locked || !options },
                  ...(options?.categories.map((entry) => ({
                    value: entry.id,
                    label: entry.nameZh,
                    hint: entry.nameEn ?? undefined,
                    disabled: locked,
                  })) ?? []),
                ]}
                onChange={(value) => fields.updatePost({ categoryId: value || null })}
              />
            </Section>
            {manage && <Section label="管理">{manage}</Section>}
          </>
        );
      case "series":
        return (
          <>
            <Section label="系列">
              <ChoiceRows
                name="post-series"
                value={post.seriesId ?? ""}
                options={[
                  { value: "", label: "不屬於系列", disabled: locked || !options },
                  ...(options?.series.map((entry) => ({
                    value: entry.id,
                    label: entry.titleZh,
                    hint: `${entry.posts} 篇`,
                    disabled: locked,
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
            </Section>
            {post.seriesId && (
              <Section label="順序">
                <FieldRow id="post-series-position" label="這篇是第幾篇">
                  <NumberInput
                    id="post-series-position"
                    min={1}
                    max={999}
                    value={post.seriesPosition === null ? "" : String(post.seriesPosition)}
                    disabled={locked}
                    className={cn(insetControl, "w-20 text-right")}
                    onChange={(text) =>
                      fields.updatePost({ seriesPosition: wholeNumber(text, 1, 999) })
                    }
                  />
                </FieldRow>
              </Section>
            )}
            {manage && <Section label="管理">{manage}</Section>}
          </>
        );
      case "tags":
        return (
          <>
            <TagInput
              id="post-tags"
              tags={post.tags}
              disabled={locked}
              onChange={(tags) => fields.updatePost({ tags })}
            />
            <Footnote>按 Enter 或逗號加入，最多 12 個。</Footnote>
          </>
        );
      case "authors":
        return (
          <>
            <AuthorEditor
              authors={post.authors}
              members={options?.members ?? []}
              disabled={locked}
              onChange={(authors) => fields.updatePost({ authors })}
              fallbackNames={item?.authors ?? []}
              lockedMemberId={studio.viewer?.level === "member" ? studio.viewer.memberId : null}
            />
            <Footnote>依署名順序；可選實驗室成員或外部作者。</Footnote>
          </>
        );
      case "publications":
        return (
          <>
            <PublicationPicker
              selected={post.publicationIds}
              publications={options?.publications ?? []}
              disabled={locked}
              onChange={(publicationIds) => fields.updatePost({ publicationIds })}
            />
            <Footnote>文章會出現在這些成果的公開頁面上。</Footnote>
          </>
        );
      case "page":
        return (
          <>
            <Section caption="閱讀權限">
              <ChoiceRows
                name="page-visibility"
                value={fields.visibility}
                options={[
                  { value: "PUBLIC", label: "公開", hint: "任何人都能閱讀", disabled: locked },
                  {
                    value: "INTERNAL",
                    label: "內部成員",
                    hint: "限已登入的成員，不進搜尋與 sitemap",
                    disabled: locked,
                  },
                ]}
                onChange={(value) => fields.setVisibility(value)}
              />
            </Section>
            <Section label="導覽名稱">
              <FieldRow id="content-nav-label" label="導覽名稱" stacked>
                <Input
                  id="content-nav-label"
                  form={formId}
                  value={fields.navigationLabel}
                  maxLength={60}
                  placeholder="預設使用頁面標題"
                  disabled={locked}
                  className={insetControl}
                  onChange={(event) => fields.setNavigationLabel(event.target.value)}
                />
              </FieldRow>
            </Section>
            {fields.visibility === "PUBLIC" ? (
              <Section caption="選單位置">
                <ChoiceRows
                  name="page-menu"
                  value={fields.menuPlacement}
                  options={[
                    {
                      value: "NONE",
                      label: "不顯示",
                      hint: "仍可由網址與搜尋開啟",
                      disabled: locked,
                    },
                    {
                      value: "MAIN",
                      label: "主選單",
                      hint: "排在「成員」之後",
                      disabled: locked,
                    },
                    {
                      value: "GROUP",
                      label: "活動與專頁",
                      hint: "收在選單的展開群組裡",
                      disabled: locked,
                    },
                  ]}
                  onChange={(value) => fields.setMenuPlacement(value)}
                />
              </Section>
            ) : (
              <Section caption="管理首頁">
                <ChoiceRows
                  name="page-home"
                  value={fields.menuPlacement === "NONE" ? "NONE" : "GROUP"}
                  options={[
                    { value: "NONE", label: "不顯示", disabled: locked },
                    {
                      value: "GROUP",
                      label: "顯示於管理首頁",
                      hint: "成員登入後在總覽看到",
                      disabled: locked,
                    },
                  ]}
                  onChange={(value) => fields.setMenuPlacement(value)}
                />
              </Section>
            )}
            {fields.menuPlacement !== "NONE" && (
              <Section label="排列順序" footer="數字小的在前；相同時依名稱排列。">
                <FieldRow id="content-menu-position" label="排列順序">
                  <NumberInput
                    id="content-menu-position"
                    min={0}
                    max={menuPositionMax}
                    value={String(fields.menuPosition)}
                    disabled={locked}
                    className={cn(insetControl, "w-20 text-right")}
                    onChange={(text) =>
                      fields.setMenuPosition(wholeNumber(text, 0, menuPositionMax) ?? 0)
                    }
                  />
                </FieldRow>
              </Section>
            )}
          </>
        );
      case "history":
        return (
          <Section label="操作紀錄" footer="開啟編輯器時載入的最近紀錄，不能從這裡還原舊版本。">
            {item?.history.map((event) => (
              <ValueRow
                key={event.id}
                label={actionNames[event.action] ?? event.action}
                detail={`v${event.version} · ${event.actor}`}
                value={
                  <time dateTime={event.createdAt} className="text-[13px] tabular-nums">
                    {formatTaipei(event.createdAt, "short")}
                  </time>
                }
              />
            ))}
          </Section>
        );
    }
  };

  return (
    <PanelStack
      title={`${kindNames[kind]}設定`}
      pageTitle={stack.view ? titles[stack.view] : null}
      pageKey={stack.view ?? "root"}
      direction={stack.direction}
      onBack={back}
      onClose={onClose}
    >
      {stack.view ? detail(stack.view) : root}
    </PanelStack>
  );
}

const spring = { type: "spring" as const, stiffness: 420, damping: 40, mass: 0.9 };

/**
 * A panel with one level of pages: a bar whose title turns into ‹ and the page's name, and pages
 * that slide sideways while the panel's height follows. Package candidate (a sheet or side
 * panel with its own drill-in, which `SectionLayout` does with URLs).
 */
function PanelStack({
  title,
  pageTitle,
  pageKey,
  direction,
  onBack,
  onClose,
  children,
}: {
  title: string;
  pageTitle: string | null;
  pageKey: string;
  direction: 1 | -1;
  onBack: () => void;
  /** Shown in sheets; the desktop panel has its own toggle. */
  onClose?: () => void;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  const offset = reduced ? 0 : 40;
  const slide: Variants = {
    enter: (d: number) => ({ x: d * offset, opacity: 0 }),
    center: { x: 0, opacity: 1 },
    exit: (d: number) => ({ x: -d * offset, opacity: 0 }),
  };
  return (
    <div>
      <div className="sticky top-0 z-10 flex h-14 items-center gap-1 bg-inherit">
        {pageTitle && (
          <button
            type="button"
            onClick={onBack}
            aria-label={`返回${title}`}
            className="-ml-2 grid size-11 shrink-0 place-items-center rounded-full text-(--link) active:opacity-60"
          >
            <ChevronLeft className="size-6" aria-hidden />
          </button>
        )}
        <h2
          className={cn("min-w-0 flex-1 truncate text-[17px] font-semibold", !pageTitle && "px-1")}
        >
          {pageTitle ?? title}
        </h2>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉"
            className="-mr-1 grid size-9 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground active:opacity-60"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </div>
      <AutoHeight>
        <AnimatePresence initial={false} mode="popLayout" custom={direction}>
          <m.div
            key={pageKey}
            custom={direction}
            variants={slide}
            initial="enter"
            animate="center"
            exit="exit"
            transition={spring}
            className="w-full"
          >
            {children}
          </m.div>
        </AnimatePresence>
      </AutoHeight>
    </div>
  );
}

/** Follows its content's height with a spring, so switching pages resizes smoothly. */
function AutoHeight({ children }: { children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | "auto">("auto");
  const reduced = useReducedMotion();
  useLayoutEffect(() => {
    const element = inner.current;
    if (!element || typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <m.div
      initial={false}
      animate={{ height }}
      transition={reduced ? { duration: 0 } : spring}
      // Clip the sliding pages sideways; the padding keeps focus rings visible.
      className="-mx-1 overflow-hidden px-1"
    >
      <div ref={inner} className="relative pb-1">
        {children}
      </div>
    </m.div>
  );
}
