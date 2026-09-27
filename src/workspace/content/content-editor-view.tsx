import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  CircleAlert,
  Cloud,
  Eye,
  History,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  Send,
  SlidersHorizontal,
  Undo2,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ContentEditor } from "../../content-editor";
import { useMediaQuery } from "@/hooks/use-media-query";
import { Notice } from "../shell/page";
import { useFocusMode } from "../shell/workspace-shell";
import { StatusBadge } from "../status-badge";
import { kindNames, kindPaths, type ContentStudio, type SaveState } from "./use-content-studio";
import { formatTaipei } from "../format-date";
import { localeNames, PostSettings, usePostOptions, type PostOptions } from "./post-settings";
import { TaxonomyManager } from "./taxonomy-manager";

/** Public URL of a post, page or draft, including the language prefix. */
function publicPath(kind: ContentStudio["kind"], slug: string, locale: "zh" | "en") {
  return `/${kind === "page" ? "zh" : locale}/${kindPaths[kind]}/${slug}`;
}

const actionNames: Record<string, string> = {
  create: "建立草稿",
  update: "儲存變更",
  publish: "發布",
  unpublish: "下架",
};
const panelKey = "hsulab.workspace.editor-panel";
const formId = "content-editor-form";

export function ContentEditorView({ studio }: { studio: ContentStudio }) {
  const { kind, item, fields, status, actions, notice, previewState } = studio;
  const [panelOpen, setPanelOpen] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  const reduced = useReducedMotion();
  const desktop = useMediaQuery("(min-width: 1024px)");
  const locked = status.busy || item?.status === "PUBLISHED";
  const isPost = kind !== "page";
  const postOptions = usePostOptions(isPost);
  const [taxonomyOpen, setTaxonomyOpen] = useState(false);
  useFocusMode(true);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(panelKey);
      // eslint-disable-next-line react/set-state-in-effect -- restore preference after hydration
      setPanelOpen(saved ? saved === "open" : window.matchMedia("(min-width: 1280px)").matches);
    } catch {
      /* Optional preference. */
    }
  }, []);
  function togglePanel() {
    setPanelOpen((open) => {
      try {
        localStorage.setItem(panelKey, open ? "closed" : "open");
      } catch {
        /* Optional preference. */
      }
      return !open;
    });
  }

  const settings = (
    <EditorSettings
      studio={studio}
      postOptions={isPost ? postOptions.options : null}
      onManageTaxonomy={() => setTaxonomyOpen(true)}
    />
  );
  const openSettings = () => (desktop ? setPanelOpen(true) : setSheetOpen(true));
  const post = fields.post;
  const categoryName = postOptions.options?.categories.find(
    (entry) => entry.id === post.categoryId,
  )?.nameZh;
  const seriesName = postOptions.options?.series.find(
    (entry) => entry.id === post.seriesId,
  )?.titleZh;
  const memberNames = new Map(
    postOptions.options?.members.map((member) => [member.id, member.displayName]),
  );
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
  const placeholder = kind === "blog" ? "文章標題" : kind === "news" ? "消息標題" : "頁面標題";

  return (
    <form
      id={formId}
      aria-label={`編輯${kindNames[kind]}`}
      data-kind={kind}
      onSubmit={(event) => void actions.save(event)}
      className="flex min-h-dvh flex-col bg-card"
    >
      {/* Top bar */}
      <div className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border/70 bg-card/90 px-2 backdrop-blur-md sm:px-4 lg:h-16">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={status.busy || status.autoSaving}
              onClick={() => void actions.backToList()}
              aria-label={`返回${kindNames[kind]}`}
            >
              <ArrowLeft />
            </Button>
          </TooltipTrigger>
          <TooltipContent>返回{kindNames[kind]}</TooltipContent>
        </Tooltip>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] text-muted-foreground">
            {kindNames[kind]}
            <span className="mx-1.5 text-border">/</span>
            <span className="text-foreground">
              {item ? fields.title || "未命名" : `新增${kindNames[kind]}`}
            </span>
          </p>
          <SaveIndicator state={status.saveState} version={item?.version} />
        </div>

        <Button
          type="button"
          variant="ghost"
          className="hidden sm:inline-flex"
          disabled={status.busy || status.autoSaving || status.sourceOpen}
          onClick={() => void actions.preview()}
        >
          <Eye />
          預覽
        </Button>
        <PrimaryActions studio={studio} />
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="hidden lg:inline-flex"
          onClick={togglePanel}
          aria-expanded={panelOpen}
          aria-controls="content-settings-panel"
          aria-label={panelOpen ? "收合設定面板" : "展開設定面板"}
        >
          {panelOpen ? <PanelRightClose /> : <PanelRightOpen />}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="lg:hidden"
          onClick={() => setSheetOpen(true)}
          aria-label="開啟設定"
        >
          <SlidersHorizontal />
        </Button>
      </div>

      <div
        className={cn(
          "grid flex-1 lg:transition-[grid-template-columns] lg:duration-300 lg:ease-(--ease-out)",
          panelOpen ? "lg:grid-cols-[minmax(0,1fr)_340px]" : "lg:grid-cols-[minmax(0,1fr)_0px]",
        )}
      >
        {/* Writing canvas: a plain page, like Notion — the column carries no frame. */}
        <div className="min-w-0">
          <div className="mx-auto w-full max-w-[760px] px-5 pt-8 pb-6 sm:px-16 sm:pt-14 lg:px-20 [--editor-min-height:calc(100dvh-26rem)] sm:[--editor-bleed:3.25rem]">
            {notice && (
              <Notice tone={notice.tone} className="mb-5">
                {notice.text}
              </Notice>
            )}
            {status.autoError && (
              <Notice tone="error" className="mb-5">
                自動儲存已暫停：{status.autoError} 請先複製目前文字，再處理錯誤。
              </Notice>
            )}
            {item?.status === "PUBLISHED" && (
              <Notice tone="info" className="mb-5">
                已發布的內容須先下架才能編輯；下架後公開頁會立即停止顯示。
              </Notice>
            )}
            <label className="block">
              <span className="sr-only">{kindNames[kind]}標題</span>
              <textarea
                rows={1}
                value={fields.title}
                onChange={(event) => {
                  fields.setTitle(event.target.value.replace(/\n/g, " "));
                  studio.clearNotice();
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  // Enter moves into the body, as in Notion.
                  document.querySelector<HTMLElement>(".tiptap")?.focus();
                }}
                placeholder={placeholder}
                required
                maxLength={180}
                disabled={locked}
                className="w-full resize-none bg-transparent text-[30px] leading-[1.2] font-bold tracking-tight outline-none [field-sizing:content] placeholder:text-muted-foreground/40 disabled:opacity-100 sm:text-[40px]"
              />
            </label>
            <dl className="mt-4 mb-8 grid gap-1 border-b border-border pb-6 text-[13px]">
              <PropertyRow label="狀態">
                <StatusBadge status={item?.status ?? "DRAFT"} />
              </PropertyRow>
              <PropertyRow label="網址">
                <PropertyButton onClick={openSettings} mono>
                  {fields.slug ? publicPath(kind, fields.slug, post.locale) : "設定網址代稱…"}
                </PropertyButton>
              </PropertyRow>
              {isPost && (
                <>
                  <PropertyRow label="語言">
                    <PropertyButton onClick={openSettings}>
                      {localeNames[post.locale]}
                    </PropertyButton>
                  </PropertyRow>
                  <PropertyRow label="作者">
                    <PropertyButton onClick={openSettings} muted={!authorNames}>
                      {authorNames || (item ? "未指定" : "你（建立後可調整）")}
                    </PropertyButton>
                  </PropertyRow>
                  <PropertyRow label="分類">
                    <PropertyButton onClick={openSettings} muted={!categoryName}>
                      {categoryName ?? "未分類"}
                      {seriesName ? ` · 系列：${seriesName}` : ""}
                    </PropertyButton>
                  </PropertyRow>
                  {post.tags.length > 0 && (
                    <PropertyRow label="標籤">
                      <PropertyButton onClick={openSettings}>
                        {post.tags.map((tag) => `#${tag}`).join(" ")}
                      </PropertyButton>
                    </PropertyRow>
                  )}
                </>
              )}
              {kind === "page" && (
                <PropertyRow label="閱讀權限">
                  <span>{fields.visibility === "INTERNAL" ? "內部成員" : "公開"}</span>
                </PropertyRow>
              )}
              {item && (
                <PropertyRow label="版本">
                  <span className="text-muted-foreground tabular-nums">v{item.version}</span>
                </PropertyRow>
              )}
            </dl>
            <span id="content-body-label" className="sr-only">
              正文
            </span>
            <ContentEditor
              key={item ? `${item.kind}:${item.id}:${status.editorRevision}` : `new:${kind}`}
              value={fields.body}
              onChange={(html) => {
                fields.setBody(html);
                studio.clearNotice();
              }}
              disabled={locked}
              onSourceModeChange={studio.setSourceOpen}
            />
          </div>
        </div>

        {/* Desktop settings panel */}
        <aside
          id="content-settings-panel"
          aria-label={`${kindNames[kind]}設定`}
          className="hidden overflow-clip border-l border-border bg-background/60 lg:block"
          inert={!panelOpen}
        >
          <AnimatePresence initial={false}>
            {panelOpen && desktop && (
              <motion.div
                initial={reduced ? false : { opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 12 }}
                transition={{ duration: 0.2 }}
                className="sticky top-16 max-h-[calc(100dvh-4rem)] w-[340px] overflow-y-auto p-5"
              >
                {settings}
              </motion.div>
            )}
          </AnimatePresence>
        </aside>
      </div>

      {/* Mobile settings sheet */}
      <Sheet open={sheetOpen && !desktop} onOpenChange={setSheetOpen}>
        <SheetContent
          side="bottom"
          className="max-h-[88dvh] gap-0 overflow-y-auto rounded-t-2xl pb-[env(safe-area-inset-bottom)]"
        >
          <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-border" aria-hidden />
          <SheetHeader className="pb-0">
            <SheetTitle>{kindNames[kind]}設定</SheetTitle>
            <SheetDescription>網址、發布狀態與操作紀錄。</SheetDescription>
          </SheetHeader>
          <div className="p-4">
            {settings}
            <Button
              type="button"
              variant="outline"
              className="mt-4 w-full sm:hidden"
              disabled={status.busy || status.autoSaving || status.sourceOpen}
              onClick={() => {
                setSheetOpen(false);
                void actions.preview();
              }}
            >
              <Eye />
              預覽
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {isPost && (
        <TaxonomyManager
          open={taxonomyOpen}
          onOpenChange={setTaxonomyOpen}
          options={postOptions.options}
          onChanged={postOptions.reload}
        />
      )}

      <Dialog open={previewState.open} onOpenChange={previewState.setOpen}>
        <DialogContent className="flex max-h-[90dvh] flex-col gap-0 p-0 sm:max-w-3xl">
          <DialogHeader className="border-b border-border px-6 py-4 text-left">
            <DialogTitle className="flex items-center gap-2 text-sm font-medium">
              <Eye className="size-4 text-muted-foreground" />
              內容預覽
              <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs text-warning">
                尚未發布
              </span>
            </DialogTitle>
            <DialogDescription className="sr-only">
              以公開頁面的排版檢視目前正文。
            </DialogDescription>
          </DialogHeader>
          <article className="overflow-y-auto px-6 py-8 sm:px-12">
            <h2 className="mb-6 text-[28px] leading-tight font-semibold tracking-tight">
              {previewState.title}
            </h2>
            <div className="rich-text" dangerouslySetInnerHTML={{ __html: previewState.html }} />
          </article>
        </DialogContent>
      </Dialog>
    </form>
  );
}

function PrimaryActions({ studio }: { studio: ContentStudio }) {
  const { item, status, actions } = studio;
  const blocked = status.busy || status.autoSaving || status.sourceOpen;
  if (!item)
    return (
      <Button type="submit" disabled={blocked}>
        {status.busy ? <Loader2 className="animate-spin" /> : <Check />}
        建立草稿
      </Button>
    );
  if (item.status === "PUBLISHED")
    return (
      <Button
        type="button"
        variant="outline"
        disabled={status.busy}
        onClick={() => void actions.changeStatus("unpublish")}
      >
        <Undo2 />
        下架
      </Button>
    );
  return (
    <>
      {status.dirty && (
        <Button
          type="submit"
          variant="outline"
          disabled={blocked}
          className="hidden sm:inline-flex"
        >
          儲存變更
        </Button>
      )}
      <Button
        type="button"
        disabled={blocked || status.dirty}
        onClick={() => void actions.changeStatus("publish")}
        title={status.dirty ? "請等待變更儲存後再發布" : undefined}
      >
        {status.busy ? <Loader2 className="animate-spin" /> : <Send />}
        發布
      </Button>
    </>
  );
}

const saveCopy: Record<SaveState, { text: string; tone: "muted" | "ok" | "busy" | "warn" }> = {
  new: { text: "建立草稿後會自動儲存", tone: "muted" },
  published: { text: "已發布 · 唯讀", tone: "ok" },
  paused: { text: "自動儲存已暫停", tone: "warn" },
  saving: { text: "正在儲存…", tone: "busy" },
  source: { text: "HTML 編輯中，暫不自動儲存", tone: "warn" },
  pending: { text: "有未儲存的變更", tone: "muted" },
  invalid: { text: "需有效標題、網址代稱與正文才能自動儲存", tone: "warn" },
  saved: { text: "所有變更已儲存", tone: "ok" },
};

function SaveIndicator({ state, version }: { state: SaveState; version?: number }) {
  const copy = saveCopy[state];
  return (
    <output
      aria-live="polite"
      className={cn(
        "flex items-center gap-1.5 truncate text-xs",
        copy.tone === "ok" && "text-success",
        copy.tone === "muted" && "text-muted-foreground",
        copy.tone === "busy" && "text-muted-foreground",
        copy.tone === "warn" && "text-warning",
      )}
    >
      {copy.tone === "busy" ? (
        <Loader2 className="size-3 animate-spin" />
      ) : copy.tone === "warn" ? (
        <CircleAlert className="size-3" />
      ) : copy.tone === "ok" ? (
        <Cloud className="size-3" />
      ) : (
        <span className="size-1.5 rounded-full bg-warning" aria-hidden />
      )}
      <span className="truncate">{copy.text}</span>
      {version !== undefined && (
        <span className="hidden text-muted-foreground sm:inline">· 版本 {version}</span>
      )}
    </output>
  );
}

function PropertyButton({
  onClick,
  children,
  mono,
  muted,
}: {
  onClick: () => void;
  children: ReactNode;
  mono?: boolean;
  muted?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "-mx-1.5 block w-full truncate rounded px-1.5 py-0.5 text-left hover:bg-muted hover:text-foreground",
        mono && "font-mono text-xs text-muted-foreground",
        muted && "text-muted-foreground",
      )}
    >
      {children}
    </button>
  );
}

function PropertyRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-h-8 grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="m-0 min-w-0">{children}</dd>
    </div>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: ReactNode;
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

function EditorSettings({
  studio,
  postOptions,
  onManageTaxonomy,
}: {
  studio: ContentStudio;
  postOptions: PostOptions | null;
  onManageTaxonomy: () => void;
}) {
  const { kind, item, fields, status } = studio;
  const locked = status.busy || item?.status === "PUBLISHED";
  const slugValid = !fields.slug || /^[a-z0-9]+(-[a-z0-9]+)*$/.test(fields.slug);
  return (
    <div className="grid gap-6">
      <section className="grid gap-4">
        <h2 className="text-xs font-semibold tracking-wide text-muted-foreground">發布</h2>
        <div className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2.5 text-sm">
          <span className="text-muted-foreground">狀態</span>
          <StatusBadge status={item?.status ?? "DRAFT"} />
        </div>
        <Field
          label="網址代稱"
          htmlFor="content-slug"
          hint={
            slugValid ? (
              <>
                只能使用小寫英文、數字與連字號。
                <span className="mt-0.5 block font-mono">
                  {publicPath(kind, fields.slug || "…", fields.post.locale)}
                </span>
              </>
            ) : (
              <span className="text-destructive">
                格式不符：請用小寫英文、數字，以單一連字號分隔。
              </span>
            )
          }
        >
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
        </Field>
        {item?.status === "PUBLISHED" && (
          <Button variant="outline" asChild className="justify-between">
            <a
              href={publicPath(item.kind, item.slug, item.locale ?? "zh")}
              target="_blank"
              rel="noopener noreferrer"
            >
              查看公開頁面
              <ArrowUpRight />
            </a>
          </Button>
        )}
      </section>

      {kind !== "page" && (
        <PostSettings studio={studio} options={postOptions} onManageTaxonomy={onManageTaxonomy} />
      )}

      {kind === "page" && (
        <section className="grid gap-4 border-t border-border pt-5">
          <h2 className="text-xs font-semibold tracking-wide text-muted-foreground">頁面</h2>
          <Field
            label="閱讀權限"
            htmlFor="content-page-visibility"
            hint="內部頁限已登入且綁定成員的帳號，不會出現在公開搜尋與 sitemap。"
          >
            <Select
              value={fields.visibility}
              disabled={locked}
              onValueChange={(value) =>
                fields.setVisibility(value === "INTERNAL" ? "INTERNAL" : "PUBLIC")
              }
            >
              <SelectTrigger id="content-page-visibility" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="PUBLIC">公開</SelectItem>
                <SelectItem value="INTERNAL">內部成員</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="導覽名稱" htmlFor="content-nav-label">
            <Input
              id="content-nav-label"
              form={formId}
              value={fields.navigationLabel}
              maxLength={60}
              placeholder="預設使用頁面標題"
              disabled={locked}
              onChange={(event) => fields.setNavigationLabel(event.target.value)}
            />
          </Field>
          <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
            <span>顯示於{fields.visibility === "PUBLIC" ? "公開導覽" : "管理首頁"}</span>
            <Switch
              checked={fields.showInNavigation}
              disabled={locked}
              onCheckedChange={(checked) => fields.setShowInNavigation(checked)}
            />
          </label>
        </section>
      )}

      {item && (
        <section className="border-t border-border pt-5">
          <Collapsible>
            <CollapsibleTrigger className="group flex w-full items-center justify-between text-xs font-semibold tracking-wide text-muted-foreground hover:text-foreground">
              <span className="flex items-center gap-1.5">
                <History className="size-3.5" />
                操作紀錄（{item.history.length}）
              </span>
              <span className="text-[11px] font-normal group-data-[state=open]:hidden">展開</span>
              <span className="hidden text-[11px] font-normal group-data-[state=open]:inline">
                收合
              </span>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <p className="mt-2 text-xs text-muted-foreground">
                開啟編輯器時載入的最近紀錄，僅供查閱，不能從此還原舊版本。
              </p>
              <ol className="mt-3 grid gap-3 border-l border-border pl-4">
                {item.history.map((event) => (
                  <li key={event.id} className="relative text-[13px]">
                    <span className="absolute top-1.5 -left-[20.5px] size-2 rounded-full border-2 border-card bg-primary/60" />
                    <strong className="font-medium">
                      {actionNames[event.action] ?? event.action}
                    </strong>
                    <span className="text-muted-foreground">
                      {" "}
                      · 版本 {event.version} · {event.actor}
                    </span>
                    <time
                      dateTime={event.createdAt}
                      className="block text-xs text-muted-foreground"
                    >
                      {formatTaipei(event.createdAt)}
                      （台灣時間）
                    </time>
                  </li>
                ))}
              </ol>
            </CollapsibleContent>
          </Collapsible>
        </section>
      )}
    </div>
  );
}
