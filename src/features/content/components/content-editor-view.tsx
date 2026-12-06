import {
  ArrowLeft,
  Check,
  CircleAlert,
  Cloud,
  Eye,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Trash2,
  Undo2,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ContentEditor } from "@/features/rich-text/components/content-editor";
import { useMediaQuery } from "@/hooks/use-media-query";
import { Notice } from "@/features/workspace/components/page-layout";
import { SignInAgainNotice } from "@/features/workspace/components/sign-in-again";
import { useFocusMode } from "@/features/workspace/components/workspace-shell";
import { StatusBadge } from "@/features/workspace/components/status-badge";
import {
  kindNames,
  type ContentStudio,
  type SaveState,
} from "@/features/content/hooks/use-content-studio";
import { localeNames, usePostOptions } from "./post-settings";
import { LanguageTabs } from "./language-tabs";
import { publicPath, SettingsNavigator, type SettingsView } from "./settings-navigator";
import { TaxonomyManager } from "./taxonomy-manager";
import { hasLevel } from "@/features/auth/lib/website-level";
import { DraftDeletion } from "./draft-deletion";
import { DeletionActions } from "@/features/workspace/components/deletion-wizard";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";

const panelKey = "hsulab.workspace.editor-panel";
const formId = "content-editor-form";

export function ContentEditorView({ studio }: { studio: ContentStudio }) {
  const { kind, item, fields, status, actions, notice, previewState } = studio;
  const [panelOpen, setPanelOpen] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  // Which settings page to show; `n` changes on every request so repeating one still opens it.
  const [request, setRequest] = useState<{ view: SettingsView | null; n: number }>({
    view: null,
    n: 0,
  });
  const reduced = useReducedMotion();
  const desktop = useMediaQuery("(min-width: 1024px)");
  const locked = status.busy;
  const isPost = kind !== "page";
  const postOptions = usePostOptions(isPost);
  const [taxonomyOpen, setTaxonomyOpen] = useState(false);
  // Members pick existing categories and series; editors also create and rename them.
  const canManageTaxonomy = isPost && hasLevel(studio.viewer?.level, "editor");
  const manageTaxonomy = canManageTaxonomy ? () => setTaxonomyOpen(true) : undefined;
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
    <SettingsNavigator
      studio={studio}
      options={isPost ? postOptions.options : null}
      onManageTaxonomy={manageTaxonomy}
      formId={formId}
      request={request}
    />
  );
  /** Opens the panel or sheet on `view`'s page (the list when omitted). */
  const openSettings = (view: SettingsView | null = null) => {
    setRequest((current) => ({ view, n: current.n + 1 }));
    if (desktop) setPanelOpen(true);
    else setSheetOpen(true);
  };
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
      <div className="sticky top-0 z-30 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center gap-2 border-b border-border/70 bg-card/90 px-2 pt-[env(safe-area-inset-top)] backdrop-blur-md sm:px-4 lg:h-16 lg:pt-0">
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

        {item?.status === "DRAFT" && (
          <DraftDeletion
            menu={false}
            kind={item.kind}
            id={item.id}
            onComplete={actions.afterDeletion}
          />
        )}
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
          onClick={() => openSettings()}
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
            <SignInAgainNotice
              signIn={studio.signIn}
              then={item ? "會自動儲存" : "會自動建立草稿"}
              className="mb-5"
            />
            {status.autoError && (
              <Notice tone="error" className="mb-5">
                <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className="min-w-0 flex-1 basis-60">
                    自動儲存已暫停：{status.autoError}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="rounded-full"
                    onClick={studio.retryAutosave}
                  >
                    再試一次
                  </Button>
                </span>
              </Notice>
            )}
            {item?.status === "PUBLISHED" && <RevisionLine studio={studio} />}
            <LanguageTabs studio={studio} />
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
                data-tour="post-title"
                required
                maxLength={180}
                disabled={locked}
                className="w-full resize-none bg-transparent text-[30px] leading-[1.2] font-bold tracking-tight outline-none [field-sizing:content] placeholder:text-muted-foreground/40 disabled:opacity-100 sm:text-[40px]"
              />
            </label>
            <dl className="mt-4 mb-6 grid gap-1 rounded-2xl bg-muted/35 px-3 py-2.5 text-[13px] sm:mb-8 sm:bg-transparent sm:px-0 sm:py-0">
              <PropertyRow label="狀態">
                <StatusBadge status={item?.status ?? "DRAFT"} changes={hasChanges(studio)} />
              </PropertyRow>
              <PropertyRow label="網址">
                <PropertyButton onClick={() => openSettings("slug")} mono>
                  {fields.slug ? publicPath(kind, fields.slug, post.locale) : "設定網址代稱…"}
                </PropertyButton>
              </PropertyRow>
              {isPost && (
                <>
                  <PropertyRow label="語言">
                    <PropertyButton onClick={() => openSettings("locale")}>
                      {localeNames[post.locale]}
                    </PropertyButton>
                  </PropertyRow>
                  <PropertyRow label="作者">
                    <PropertyButton onClick={() => openSettings("authors")} muted={!authorNames}>
                      {authorNames || (item ? "未指定" : "你（建立後可調整）")}
                    </PropertyButton>
                  </PropertyRow>
                  <PropertyRow label="分類">
                    <PropertyButton onClick={() => openSettings("category")} muted={!categoryName}>
                      {categoryName ?? "未分類"}
                      {seriesName ? ` · 系列：${seriesName}` : ""}
                    </PropertyButton>
                  </PropertyRow>
                  {post.tags.length > 0 && (
                    <PropertyRow label="標籤">
                      <PropertyButton onClick={() => openSettings("tags")}>
                        {post.tags.map((tag) => `#${tag}`).join(" ")}
                      </PropertyButton>
                    </PropertyRow>
                  )}
                </>
              )}
              {kind === "page" && (
                <PropertyRow label="閱讀權限">
                  <PropertyButton onClick={() => openSettings("page")}>
                    {fields.visibility === "INTERNAL" ? "內部成員" : "公開"}
                  </PropertyButton>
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
              images
            />
          </div>
        </div>

        {/* Desktop settings panel */}
        <aside
          id="content-settings-panel"
          aria-label={`${kindNames[kind]}設定`}
          className="hidden overflow-clip border-l border-border bg-background lg:block"
          inert={!panelOpen}
        >
          <AnimatePresence initial={false}>
            {panelOpen && desktop && (
              <motion.div
                initial={reduced ? false : { opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 12 }}
                transition={{ duration: 0.2 }}
                className="sticky top-16 max-h-[calc(100dvh-4rem)] w-[340px] overflow-y-auto bg-background px-5 pb-5"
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
          showCloseButton={false}
          className="gap-0 [--sheet-max:88dvh] overflow-y-auto overscroll-contain rounded-t-[28px] border-0 bg-background px-4 pb-[calc(1rem+max(0px,env(safe-area-inset-bottom)-var(--dialog-viewport-bottom,0px)))]"
        >
          <div
            className="sticky top-0 z-20 -mx-4 flex justify-center bg-background pt-2"
            aria-hidden
          >
            <span className="h-1 w-10 rounded-full bg-border" />
          </div>
          <SheetTitle className="sr-only">{kindNames[kind]}設定</SheetTitle>
          <SheetDescription className="sr-only">網址、分類、作者與操作紀錄。</SheetDescription>
          <SettingsNavigator
            studio={studio}
            options={isPost ? postOptions.options : null}
            onManageTaxonomy={manageTaxonomy}
            formId={formId}
            request={request}
            onClose={() => setSheetOpen(false)}
            footer={
              <Button
                type="button"
                variant="outline"
                className="mt-5 w-full rounded-full sm:hidden"
                disabled={status.busy || status.autoSaving || status.sourceOpen}
                onClick={() => {
                  setSheetOpen(false);
                  void actions.preview();
                }}
              >
                <Eye />
                預覽
              </Button>
            }
          />
        </SheetContent>
      </Sheet>

      {canManageTaxonomy && (
        <TaxonomyManager
          open={taxonomyOpen}
          onOpenChange={setTaxonomyOpen}
          options={postOptions.options}
          onChanged={postOptions.reload}
        />
      )}

      <Dialog open={previewState.open} onOpenChange={previewState.setOpen}>
        <DialogContent className="flex max-h-[min(90dvh,calc(var(--dialog-viewport-height,100dvh)-2rem))] flex-col gap-0 p-0 sm:max-w-3xl">
          <DialogHeader className="border-b border-border px-6 py-4 text-left">
            <DialogTitle className="flex items-center gap-2 text-sm font-medium">
              <Eye className="size-4 text-muted-foreground" />
              內容預覽
              <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs text-warning">
                {previewState.changes ? "未發布的變更" : "尚未發布"}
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

/** A published item with changes that are saved or still being typed. */
const hasChanges = (studio: ContentStudio) =>
  studio.item?.status === "PUBLISHED" && (studio.item.revision !== null || studio.status.dirty);

/**
 * One calm line under the language tabs while a published item is open: edits here are a
 * draft, and visitors keep reading the published version until 發布更新.
 */
function RevisionLine({ studio }: { studio: ContentStudio }) {
  const changes = hasChanges(studio);
  const blocked = studio.status.busy || studio.status.autoSaving || studio.status.sourceOpen;
  return (
    <p
      data-revision-line
      className="mb-4 flex min-h-8 items-center gap-2 text-[13px] text-muted-foreground"
    >
      <span
        className={cn("size-1.5 shrink-0 rounded-full", changes ? "bg-warning" : "bg-success")}
        aria-hidden
      />
      <span className="min-w-0 flex-1 truncate">
        {changes ? "編輯中的草稿 · 公開頁維持原版" : "已發布 · 修改會先存成草稿"}
      </span>
      {changes && (
        <button
          type="button"
          disabled={blocked}
          onClick={() => void studio.actions.preview()}
          className="-my-1 shrink-0 rounded-full px-2.5 py-1.5 font-medium text-foreground hover:bg-muted disabled:opacity-50"
        >
          預覽
        </button>
      )}
    </p>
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
  if (item.status === "PUBLISHED") {
    const changes = hasChanges(studio);
    return (
      <>
        <DeletionActions label="已發布內容的選項">
          <DropdownMenuItem
            className="min-h-11"
            disabled={!changes || status.busy || status.autoSaving}
            onSelect={() => void actions.changeStatus("discard")}
          >
            <RotateCcw aria-hidden />
            捨棄變更
          </DropdownMenuItem>
          <DropdownMenuItem
            className="min-h-11"
            disabled={blocked || status.dirty}
            onSelect={() => void actions.changeStatus("unpublish")}
          >
            <Undo2 aria-hidden />
            下架
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DraftDeletion
            kind={item.kind}
            id={item.id}
            menu={false}
            trigger={
              <DropdownMenuItem
                variant="destructive"
                className="min-h-11"
                onSelect={(event) => event.preventDefault()}
              >
                <Trash2 aria-hidden />
                刪除…
              </DropdownMenuItem>
            }
            onComplete={actions.afterDeletion}
          />
        </DeletionActions>
        <Button
          type="button"
          disabled={blocked || status.dirty || !item.revision}
          onClick={() => void actions.changeStatus("publish-update")}
          title={status.dirty ? "請等待變更儲存後再發布" : undefined}
        >
          {status.busy ? <Loader2 className="animate-spin" /> : <Send />}
          發布更新
        </Button>
      </>
    );
  }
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
        data-tour="post-publish"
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
  published: { text: "已發布", tone: "ok" },
  revised: { text: "變更已儲存，尚未發布", tone: "ok" },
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

export function PropertyButton({
  onClick,
  children,
  mono,
  muted,
  tour,
}: {
  onClick: () => void;
  children: ReactNode;
  mono?: boolean;
  muted?: boolean;
  /** A `data-tour` anchor for a task tour. */
  tour?: string;
}) {
  return (
    <button
      type="button"
      data-tour={tour}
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

export function PropertyRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-h-8 grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="m-0 min-w-0">{children}</dd>
    </div>
  );
}
