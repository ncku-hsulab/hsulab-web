import {
  ChevronLeft,
  Eye,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  Undo2,
} from "lucide-react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useDelayedPending } from "@ncku-hsulab/ui/loading";
import { Bleed } from "@ncku-hsulab/ui/bleed";
import { Button } from "@ncku-hsulab/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@ncku-hsulab/ui/dialog";
import { DropdownMenuItem, DropdownMenuSeparator } from "@ncku-hsulab/ui/dropdown-menu";
import { useFocusLayout } from "@ncku-hsulab/ui/focus-layout";
import { useMediaQuery } from "@ncku-hsulab/ui/hooks/use-media-query";
import { NavIconButton, NavMoreMenu } from "@ncku-hsulab/ui/nav-actions";
import { PANES_QUERY } from "@ncku-hsulab/ui/navigation/breakpoints";
import { useNavStack } from "@ncku-hsulab/ui/navigation/nav-stack";
import { Notice } from "@ncku-hsulab/ui/page-layout";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@ncku-hsulab/ui/sheet";
import { StatusBadge } from "@ncku-hsulab/ui/status-badge";
import { StatusText, type StatusTone } from "@ncku-hsulab/ui/status-text";
import { cn } from "@/lib/utils";
import { ContentEditor } from "@/features/rich-text/components/content-editor";
import { SignInAgainNotice } from "@/features/workspace/components/sign-in-again";
import {
  kindNames,
  type ContentStudio,
  type SaveState,
} from "@/features/content/hooks/use-content-studio";
import { hasLevel } from "@/features/auth/lib/website-level";
import { localeNames, usePostOptions } from "./post-settings";
import { LanguageTabs } from "./language-tabs";
import { publicPath, SettingsNavigator, type SettingsView } from "./settings-navigator";
import { TaxonomyManager } from "./taxonomy-manager";
import { contentState } from "@/features/content/lib/content-state";
import { DraftDeletion } from "./draft-deletion";

const panelKey = "hsulab.workspace.editor-panel";
const formId = "content-editor-form";

/**
 * The writing screen of a blog post, news item or page: a top bar (back, the title and a quiet
 * save state, then 預覽, the main action and ⋯), a plain writing column, and the settings beside
 * it on desktops or in a sheet on phones. It takes the whole phone screen (focus layout).
 */
export function ContentEditorView({ studio }: { studio: ContentStudio }) {
  const { kind, item, fields, status, actions, notice, previewState } = studio;
  const [panelOpen, setPanelOpen] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  // The settings page that is open, shared by the desktop panel and the phone sheet.
  const settings = useNavStack<SettingsView>();
  const panelScroller = useRef<HTMLDivElement>(null);
  const sheetScroller = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  // The panel sits beside the writing column from the desktop breakpoint.
  const desktop = useMediaQuery(PANES_QUERY);
  const locked = status.busy;
  const isPost = kind !== "page";
  const postOptions = usePostOptions(isPost);
  const [taxonomyOpen, setTaxonomyOpen] = useState(false);
  // Members pick existing categories and series; editors also create and rename them.
  const canManageTaxonomy = isPost && hasLevel(studio.viewer?.level, "editor");
  const manageTaxonomy = canManageTaxonomy ? () => setTaxonomyOpen(true) : undefined;
  useFocusLayout(true);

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

  /** Opens the panel or sheet on `view`'s page (the list when omitted). */
  const openSettings = (view: SettingsView | null = null) => {
    // A panel already on screen moves to the page; one that opens shows it still.
    const shown = desktop ? panelOpen : sheetOpen;
    settings.reset(
      view ? [view] : [],
      !shown ? "still" : view ? (settings.top ? "sibling" : "forward") : "back",
    );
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
  const blocked = status.busy || status.autoSaving || status.sourceOpen;
  const state = contentState(item?.status, hasChanges(studio));

  return (
    <form
      id={formId}
      aria-label={`編輯${kindNames[kind]}`}
      data-kind={kind}
      onSubmit={(event) => void actions.save(event)}
      // The shell's column pads its pages; the editor's bar starts at the very top.
      className="-mt-5 flex min-h-full flex-col lg:-mt-9"
    >
      {/* Top bar: back, where and the save state, then the page's actions. */}
      {/* Three slots: back and actions share the leftover width equally, so the title is centred
          whenever it fits. When space runs out the back label and the title truncate; they never overlap. */}
      <div
        data-editor-header=""
        className="sticky top-0 z-30 isolate flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center gap-2 pt-[env(safe-area-inset-top)] lg:h-16 lg:pt-0"
      >
        <Bleed className="border-b border-border" />
        <div className="@container flex min-w-11 flex-1 basis-0 justify-start">
          <button
            type="button"
            disabled={status.busy || status.autoSaving}
            onClick={actions.backToList}
            aria-label={`返回${kindNames[kind]}`}
            className="-ml-2 flex h-11 min-w-0 max-w-full shrink items-center rounded-full pr-2 pl-1 text-[17px] text-(--link) transition-opacity active:opacity-60 disabled:opacity-40"
          >
            <ChevronLeft className="size-6" aria-hidden />
            <span className="min-w-0 truncate max-sm:sr-only @max-[8rem]:hidden">
              {kindNames[kind]}
            </span>
          </button>
        </div>
        <div className="min-w-0 shrink px-1 text-center">
          <p className="truncate text-[15px] font-semibold">
            {item ? fields.title || "未命名" : `新增${kindNames[kind]}`}
          </p>
          <SaveIndicator state={status.saveState} />
        </div>
        <div className="flex min-w-max flex-1 basis-0 items-center justify-end gap-1">
          <NavIconButton
            type="button"
            icon={Eye}
            label="預覽"
            className="max-sm:hidden"
            disabled={blocked}
            onClick={() => void actions.preview()}
          />
          <NavIconButton
            type="button"
            icon={
              panelOpen && desktop ? PanelRightClose : desktop ? PanelRightOpen : SlidersHorizontal
            }
            label={desktop ? (panelOpen ? "收合設定" : "展開設定") : "設定"}
            aria-expanded={desktop ? panelOpen : sheetOpen}
            aria-controls={desktop ? "content-settings-panel" : undefined}
            onClick={desktop ? togglePanel : () => openSettings()}
          />
          <MoreActions studio={studio} onPreview={() => void actions.preview()} />
          <PrimaryAction studio={studio} />
        </div>
      </div>

      <div
        className={cn(
          "grid flex-1 gap-8 lg:transition-[grid-template-columns] lg:duration-300 lg:ease-(--ease-out)",
          panelOpen ? "lg:grid-cols-[minmax(0,1fr)_320px]" : "lg:grid-cols-[minmax(0,1fr)_0px]",
        )}
      >
        {/* Writing canvas: a plain page, like Notion — the column carries no frame. */}
        <div className="min-w-0">
          <div className="mx-auto w-full max-w-[720px] pt-6 pb-6 sm:pt-12 [--editor-min-height:calc(100dvh-26rem)] sm:[--editor-bleed:3.25rem] sm:px-12">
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
              <Notice
                tone="error"
                className="mb-5"
                action={
                  <Button type="button" size="sm" variant="outline" onClick={studio.retryAutosave}>
                    再試一次
                  </Button>
                }
              >
                自動儲存已暫停：{status.autoError}
              </Notice>
            )}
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
                  if (
                    event.key !== "Enter" ||
                    event.nativeEvent.isComposing ||
                    event.nativeEvent.keyCode === 229
                  )
                    return;
                  event.preventDefault();
                  // Enter moves into the body, as in Notion.
                  event.currentTarget.form
                    ?.querySelector<HTMLElement>('.tiptap[contenteditable="true"]')
                    ?.focus();
                }}
                placeholder={placeholder}
                data-tour="post-title"
                required
                maxLength={180}
                disabled={locked}
                className="w-full resize-none bg-transparent text-[30px] leading-[1.2] font-bold tracking-tight outline-none [field-sizing:content] placeholder:text-muted-foreground/40 disabled:opacity-100 sm:text-[40px]"
              />
            </label>
            <dl className="mt-4 mb-6 grid gap-0.5 text-[13px] sm:mb-8">
              <PropertyRow label="狀態">
                <StatusText
                  label={state.label}
                  tone={state.tone}
                  info={
                    item?.status === "PUBLISHED"
                      ? "修改會先存成草稿，按「發布更新」前公開頁維持原版。"
                      : undefined
                  }
                />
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

        {/* Desktop settings, beside the writing column. */}
        <aside
          id="content-settings-panel"
          aria-label={`${kindNames[kind]}設定`}
          className="hidden overflow-clip lg:block"
          inert={!panelOpen}
        >
          <AnimatePresence initial={false}>
            {panelOpen && desktop && (
              <m.div
                initial={reduced ? false : { opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 12 }}
                transition={{ duration: 0.2 }}
                ref={panelScroller}
                className="no-scrollbar sticky top-16 max-h-[calc(100dvh-4rem)] w-[320px] overflow-y-auto pb-6"
              >
                <SettingsNavigator
                  studio={studio}
                  options={isPost ? postOptions.options : null}
                  onManageTaxonomy={manageTaxonomy}
                  formId={formId}
                  stack={settings}
                  scroller={panelScroller}
                />
              </m.div>
            )}
          </AnimatePresence>
        </aside>
      </div>

      {/* Phone settings sheet */}
      <Sheet open={sheetOpen && !desktop} onOpenChange={setSheetOpen}>
        <SheetContent
          ref={sheetScroller}
          side="bottom"
          showCloseButton={false}
          className="gap-0 [--sheet-max:88dvh] overflow-y-auto overscroll-contain px-4 pb-[calc(1rem+max(0px,env(safe-area-inset-bottom)-var(--dialog-viewport-bottom,0px)))]"
        >
          <SheetTitle className="sr-only">{kindNames[kind]}設定</SheetTitle>
          <SheetDescription className="sr-only">網址、分類、作者與操作紀錄。</SheetDescription>
          <SettingsNavigator
            studio={studio}
            options={isPost ? postOptions.options : null}
            onManageTaxonomy={manageTaxonomy}
            formId={formId}
            stack={settings}
            scroller={sheetScroller}
            onClose={() => setSheetOpen(false)}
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
        <DialogContent
          surface="classic"
          className="flex max-h-[min(90dvh,calc(var(--dialog-viewport-height,100dvh)-2rem))] flex-col gap-0 p-0 sm:max-w-3xl"
        >
          <DialogHeader className="px-6 py-4 text-left">
            <DialogTitle className="flex items-center gap-2 text-[15px] font-semibold">
              預覽
              <StatusBadge label={previewState.changes ? "未發布的變更" : "尚未發布"} tone="warn" />
            </DialogTitle>
            <DialogDescription className="sr-only">
              以公開頁面的排版檢視目前正文。
            </DialogDescription>
          </DialogHeader>
          <article className="overflow-y-auto px-6 pb-8 sm:px-12">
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

/** The one main action: 建立草稿, 發布, or 發布更新 (only once there are changes). */
function PrimaryAction({ studio }: { studio: ContentStudio }) {
  const { item, status, actions } = studio;
  // While a write runs the action refuses presses (pending); an autosave or the HTML source
  // editor would race it, so those still disable it.
  const blocked = status.autoSaving || status.sourceOpen;
  const pending = status.busy;
  if (!item)
    return (
      <Button
        type="submit"
        size="sm"
        className="ml-1 rounded-full"
        disabled={blocked}
        pending={pending}
      >
        建立草稿
      </Button>
    );
  if (item.status === "PUBLISHED")
    return (
      <Button
        type="button"
        size="sm"
        className="ml-1 rounded-full"
        disabled={blocked || status.dirty || !item.revision}
        pending={pending}
        onClick={() => void actions.changeStatus("publish-update")}
        title={status.dirty ? "請等待變更儲存後再發布" : undefined}
      >
        發布更新
      </Button>
    );
  return (
    <Button
      type="button"
      size="sm"
      className="ml-1 rounded-full"
      data-tour="post-publish"
      disabled={blocked || status.dirty}
      pending={pending}
      onClick={() => void actions.changeStatus("publish")}
      title={status.dirty ? "請等待變更儲存後再發布" : undefined}
    >
      發布
    </Button>
  );
}

/** ⋯: the rarer actions — 預覽 on phones, 儲存, 捨棄變更, 下架 and 刪除…. */
function MoreActions({ studio, onPreview }: { studio: ContentStudio; onPreview: () => void }) {
  const { item, status, actions } = studio;
  const blocked = status.busy || status.autoSaving || status.sourceOpen;
  if (!item)
    return (
      <span className="sm:hidden">
        <NavMoreMenu label="草稿的選項">
          <DropdownMenuItem className="min-h-11" disabled={blocked} onSelect={onPreview}>
            <Eye aria-hidden />
            預覽
          </DropdownMenuItem>
        </NavMoreMenu>
      </span>
    );
  const changes = hasChanges(studio);
  const published = item.status === "PUBLISHED";
  return (
    <NavMoreMenu label={published ? "已發布內容的選項" : "草稿的選項"}>
      <DropdownMenuItem className="min-h-11 sm:hidden" disabled={blocked} onSelect={onPreview}>
        <Eye aria-hidden />
        預覽
      </DropdownMenuItem>
      {!published && (
        <DropdownMenuItem
          className="min-h-11"
          disabled={blocked || !status.dirty}
          onSelect={() => void actions.save()}
        >
          <Save aria-hidden />
          立即儲存
        </DropdownMenuItem>
      )}
      {published && (
        <>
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
        </>
      )}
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
    </NavMoreMenu>
  );
}

/**
 * The save state under the title, only when it is worth knowing (DESIGN.md §6): saving, not
 * saved yet, or paused. Saved is the normal state and says nothing.
 */
const saveCopy: Record<SaveState, { text: string; tone: StatusTone } | null> = {
  new: null,
  published: null,
  revised: null,
  saved: null,
  saving: { text: "儲存中", tone: "pending" },
  pending: { text: "未儲存", tone: "quiet" },
  paused: { text: "自動儲存已暫停", tone: "warn" },
  source: { text: "HTML 編輯中", tone: "warn" },
  invalid: { text: "尚未自動儲存", tone: "warn" },
};
const saveInfo: Partial<Record<SaveState, string>> = {
  source: "關閉 HTML 編輯後才會自動儲存。",
  invalid: "需有效的標題、網址代稱與正文才能自動儲存。",
};

function SaveIndicator({ state }: { state: SaveState }) {
  // An autosave that finishes within 300 ms shows nothing (DESIGN.md §6.1).
  const slowSave = useDelayedPending(state === "saving");
  const copy = state === "saving" && !slowSave ? null : saveCopy[state];
  return (
    <output aria-live="polite" className="flex justify-center">
      {copy &&
        (copy.tone === "pending" ? (
          <span className="flex items-center gap-1 text-[12px] text-muted-foreground">
            <Loader2 className="size-3 animate-spin motion-reduce:animate-none" aria-hidden />
            {copy.text}
          </span>
        ) : (
          <StatusText
            label={copy.text}
            tone={copy.tone}
            info={saveInfo[state]}
            className="text-[12px] font-normal"
          />
        ))}
    </output>
  );
}

/** A property under the title that opens its setting (Notion style); also used by 成果. */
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
        "-mx-1.5 block min-h-8 w-full truncate rounded-md px-1.5 py-1 text-left transition-colors hover:bg-muted active:bg-muted",
        mono && "font-mono text-[12px] text-muted-foreground",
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
