import {
  ArrowUpRight,
  BadgeCheck,
  ChevronLeft,
  Eye,
  PanelRightClose,
  PanelRightOpen,
  SlidersHorizontal,
  Save,
  Trash2,
  Undo2,
} from "lucide-react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Bleed } from "@ncku-hsulab/ui/bleed";
import { Button } from "@ncku-hsulab/ui/button";
import { DropdownMenuItem, DropdownMenuSeparator } from "@ncku-hsulab/ui/dropdown-menu";
import { useFocusLayout } from "@ncku-hsulab/ui/focus-layout";
import { useMediaQuery } from "@ncku-hsulab/ui/hooks/use-media-query";
import { PANES_QUERY } from "@ncku-hsulab/ui/navigation/breakpoints";
import { useNavStack } from "@ncku-hsulab/ui/navigation/nav-stack";
import { Input } from "@ncku-hsulab/ui/input";
import { NavIconButton, NavMoreMenu } from "@ncku-hsulab/ui/nav-actions";
import { Notice } from "@ncku-hsulab/ui/page-layout";
import { Segmented } from "@ncku-hsulab/ui/segmented";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@ncku-hsulab/ui/sheet";
import { StatusText } from "@ncku-hsulab/ui/status-text";
import { Switch } from "@ncku-hsulab/ui/switch";
import { ContentEditor } from "@/features/rich-text/components/content-editor";
import { PropertyRow } from "@/features/content/components/content-editor-view";
import { SignInAgainNotice } from "@/features/workspace/components/sign-in-again";
import {
  typeLabels,
  type PublicationAdmin,
} from "@/features/publications/hooks/use-publication-admin";
import { outputPagePath } from "@/features/publications/lib/output-links";
import { hasLevel } from "@/features/auth/lib/website-level";
import { PreviewDialog } from "./preview-dialog";
import { PublicationSettings, type View } from "./publication-settings";
import { PublicationSummary } from "./publication-summary";
import { PublicationDeletion } from "./publication-deletion";

/**
 * Same shape as the blog editor: a top bar (back, the title and its state, then 預覽, settings,
 * ⋯ and the main action), the title and properties on a plain page, the writing area below,
 * and the less frequent settings beside it on desktops or in a sheet on phones. It takes the
 * whole phone screen (focus layout).
 */
export function PublicationEditor({ admin }: { admin: PublicationAdmin }) {
  const { item, mode, fields, isPaper, readOnly, busy, dirty, notice, actions, preview } = admin;
  const [language, setLanguage] = useState<"zh" | "en">("zh");
  // Opened from an author chip in the list: start on the author list (sheet on phones).
  const [sheetOpen, setSheetOpen] = useState(
    () =>
      admin.openSection === "authors" &&
      typeof window !== "undefined" &&
      !window.matchMedia(PANES_QUERY).matches,
  );
  const [panelOpen, setPanelOpen] = useState(true);
  // The settings page that is open, shared by the desktop panel and the phone sheet.
  const settings = useNavStack<View>(admin.openSection === "authors" ? ["authors"] : []);
  const panelScroller = useRef<HTMLDivElement>(null);
  const sheetScroller = useRef<HTMLDivElement>(null);
  const desktop = useMediaQuery(PANES_QUERY);
  const reduced = useReducedMotion();
  const deleteTrigger = useRef<HTMLButtonElement>(null);
  useFocusLayout(true);
  const locked = busy || item?.status === "PUBLISHED";
  const blocked = busy || fields.sourceOpen;
  const english = language === "en";
  const bodyLabel = isPaper
    ? "頁面內容"
    : fields.type === "RESEARCH_UPDATE"
      ? "近況與階段成果"
      : fields.type === "PROJECT"
        ? "計畫內容"
        : "研究內容";
  const englishFilled = Boolean(
    fields.english.titleEn || fields.english.summaryEn || fields.english.bodyEn,
  );
  const openSettings = (view: View) => {
    // A panel already on screen moves to the page; one that opens shows it still.
    const shown = desktop ? panelOpen : sheetOpen;
    if (settings.top !== view)
      settings.reset([view], !shown ? "still" : settings.top ? "sibling" : "forward");
    if (desktop) setPanelOpen(true);
    else setSheetOpen(true);
  };
  const openPanel = () => {
    settings.reset([]);
    if (desktop) setPanelOpen(true);
    else setSheetOpen(true);
  };
  const setEnglish = (key: keyof typeof fields.english, value: string) =>
    fields.setEnglish((previous) => ({ ...previous, [key]: value }));

  /** Year and venue live in the settings panel, where the browser cannot point at them. */
  const missingSetting = (): View | null =>
    !/^\d{4}$/.test(fields.year.trim())
      ? "year"
      : isPaper && !fields.venue.trim()
        ? "source"
        : null;

  const form = useRef<HTMLFormElement>(null);
  const title = useRef<HTMLTextAreaElement>(null);
  const focusTitle = useRef(false);
  function showMissingTitle(input: HTMLTextAreaElement) {
    input.setCustomValidity("請填寫中文頁面的成果標題。");
    input.focus();
    input.reportValidity();
  }
  function checkTitle() {
    if (fields.title.trim()) return true;
    if (english) {
      // The Chinese pane mounts after the other pane has finished its exit.
      focusTitle.current = true;
      setLanguage("zh");
    } else if (title.current) showMissingTitle(title.current);
    return false;
  }

  const published = item?.status === "PUBLISHED";
  const panelShown = desktop && panelOpen;

  return (
    <form
      ref={form}
      onSubmit={(event) => {
        if (!checkTitle()) return event.preventDefault();
        const missing = missingSetting();
        if (missing) {
          event.preventDefault();
          openSettings(missing);
          return;
        }
        void actions.save(event);
      }}
      aria-label={mode === "create" ? "新增成果" : "編輯成果"}
      // The shell's column pads its pages; the editor's bar starts at the very top.
      className="-mt-5 flex min-h-full flex-col lg:-mt-9"
    >
      {/* Top bar: back, where and the state, then the page's actions. */}
      {/* Three slots: back and actions share the leftover width equally, so the title is centred
          whenever it fits. When space runs out the back label and the title truncate; they never overlap. */}
      <div
        data-editor-header=""
        className="sticky top-0 isolate z-30 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center gap-2 pt-[env(safe-area-inset-top)] lg:h-16 lg:pt-0"
      >
        <Bleed className="border-b border-border" />
        <div className="@container flex min-w-11 flex-1 basis-0 justify-start">
          <button
            type="button"
            disabled={busy}
            onClick={() => void actions.backToList()}
            aria-label="返回研究與成果"
            className="-ml-2 flex h-11 min-w-0 max-w-full shrink items-center rounded-full pr-2 pl-1 text-[17px] text-(--link) transition-opacity active:opacity-60 disabled:opacity-40"
          >
            <ChevronLeft className="size-6" aria-hidden />
            <span className="min-w-0 truncate max-sm:sr-only @max-[8rem]:hidden">研究與成果</span>
          </button>
        </div>
        <div className="min-w-0 shrink px-1 text-center">
          <p className="truncate text-[15px] font-semibold">
            {item ? fields.title || "未命名" : `新增${typeLabels[fields.type]}`}
          </p>
          <output aria-live="polite" className="flex min-h-4 justify-center">
            {dirty ? (
              <StatusText label="未儲存" tone="quiet" className="text-[12px] font-normal" />
            ) : published ? (
              <StatusText
                label="已發布"
                tone="quiet"
                info="作者可以關聯到成員；其他修改要先下架。"
                className="text-[12px] font-normal"
              />
            ) : null}
          </output>
        </div>
        <div className="flex min-w-max flex-1 basis-0 items-center justify-end gap-1">
          <NavIconButton
            type="button"
            icon={Eye}
            label="預覽"
            className="max-sm:hidden"
            disabled={blocked}
            onClick={() => void actions.preview(language)}
          />
          <NavIconButton
            type="button"
            icon={
              panelOpen && desktop ? PanelRightClose : desktop ? PanelRightOpen : SlidersHorizontal
            }
            label={desktop ? (panelOpen ? "收合設定" : "展開設定") : "設定"}
            aria-expanded={desktop ? panelOpen : sheetOpen}
            aria-controls={desktop ? "publication-settings-panel" : undefined}
            onClick={() => {
              if (desktop) setPanelOpen((open) => !open);
              else {
                settings.reset([]);
                setSheetOpen(true);
              }
            }}
          />
          {item ? (
            <NavMoreMenu label="成果的選項">
              {item.status === "DRAFT" && dirty && (
                <DropdownMenuItem
                  className="min-h-11 sm:hidden"
                  disabled={blocked}
                  onSelect={() => form.current?.requestSubmit()}
                >
                  <Save aria-hidden />
                  儲存草稿
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                className="min-h-11 sm:hidden"
                disabled={blocked}
                onSelect={() => void actions.preview(language)}
              >
                <Eye aria-hidden />
                預覽
              </DropdownMenuItem>
              {published && (
                <>
                  <DropdownMenuItem className="min-h-11" asChild>
                    <a
                      href={`/zh${outputPagePath(item.slug)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ArrowUpRight aria-hidden />
                      查看公開頁
                    </a>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="min-h-11"
                    disabled={busy}
                    onSelect={() => void actions.changeStatus("unpublish")}
                  >
                    <Undo2 aria-hidden />
                    下架
                  </DropdownMenuItem>
                </>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                className="min-h-11"
                onSelect={() => deleteTrigger.current?.click()}
              >
                <Trash2 aria-hidden />
                刪除…
              </DropdownMenuItem>
            </NavMoreMenu>
          ) : (
            <span className="sm:hidden">
              <NavMoreMenu label="草稿的選項">
                <DropdownMenuItem
                  className="min-h-11"
                  disabled={blocked}
                  onSelect={() => void actions.preview(language)}
                >
                  <Eye aria-hidden />
                  預覽
                </DropdownMenuItem>
              </NavMoreMenu>
            </span>
          )}
          {item?.status === "DRAFT" && dirty && (
            <Button
              type="submit"
              size="sm"
              variant="ghost"
              className="rounded-full max-sm:hidden"
              disabled={fields.sourceOpen}
            >
              儲存
            </Button>
          )}
          {!item && (
            <Button
              type="submit"
              size="sm"
              data-tour="publication-create"
              className="ml-1 rounded-full"
              disabled={fields.sourceOpen}
              pending={busy}
            >
              建立草稿
            </Button>
          )}
          {item?.status === "DRAFT" && (
            <Button
              type="button"
              size="sm"
              data-tour="publication-publish"
              className="ml-1 rounded-full"
              disabled={fields.sourceOpen}
              pending={busy}
              onClick={(event) => {
                // Saving first needs the same fields a save does; the form checks the rest.
                if (dirty && !checkTitle()) return;
                const missing = dirty ? missingSetting() : null;
                if (missing) return openSettings(missing);
                if (dirty && !event.currentTarget.form?.reportValidity()) return;
                void actions.changeStatus("publish");
              }}
            >
              {dirty ? "儲存並發布" : "發布"}
            </Button>
          )}
        </div>
      </div>
      {item && (
        <PublicationDeletion
          id={item.id}
          menu={false}
          label={item.title}
          trigger={<button ref={deleteTrigger} type="button" hidden tabIndex={-1} aria-hidden />}
          onComplete={actions.afterDeletion}
        />
      )}

      <div
        className={cn(
          "grid flex-1 gap-8 lg:transition-[grid-template-columns] lg:duration-300 lg:ease-(--ease-out)",
          panelOpen ? "lg:grid-cols-[minmax(0,1fr)_320px]" : "lg:grid-cols-[minmax(0,1fr)_0px]",
        )}
      >
        {/* Writing canvas: a plain page — the column carries no frame. */}
        <div className="min-w-0">
          <div className="mx-auto w-full max-w-[720px] pt-6 pb-10 sm:px-12 sm:pt-12 [--editor-min-height:calc(100dvh-30rem)] sm:[--editor-bleed:3.25rem]">
            <SignInAgainNotice
              signIn={admin.signIn}
              then={item ? "會自動繼續儲存" : "會自動建立草稿"}
              className="mb-5"
            />
            {notice && (
              <Notice tone={notice.tone} className="mb-5">
                {notice.text}
              </Notice>
            )}
            {fields.sourceOpen && (
              <Notice tone="warning" className="mb-5">
                套用 HTML 來源後才能儲存或預覽。
              </Notice>
            )}

            <Segmented
              label="語言版本"
              size="sm"
              className="mb-5"
              value={language}
              onChange={setLanguage}
              options={[
                { value: "zh", label: "中文" },
                {
                  value: "en",
                  disabled: fields.sourceOpen && !english,
                  label: (
                    <span className="flex items-center gap-1.5">
                      English
                      {!englishFilled && (
                        <span
                          className="size-1.5 rounded-full bg-muted-foreground/40"
                          aria-label="尚未填寫"
                        />
                      )}
                    </span>
                  ),
                },
              ]}
            />

            <AnimatePresence initial={false} mode="wait">
              <m.div
                key={language}
                initial={reduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4, transition: { duration: 0.1 } }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                lang={english ? "en" : undefined}
              >
                <label className="block">
                  <span className="sr-only">{english ? "English title" : "標題"}</span>
                  <textarea
                    rows={1}
                    ref={(input) => {
                      title.current = input;
                      if (input && !english && focusTitle.current) {
                        focusTitle.current = false;
                        showMissingTitle(input);
                      }
                    }}
                    value={english ? fields.english.titleEn : fields.title}
                    onChange={(event) => {
                      event.currentTarget.setCustomValidity("");
                      const value = event.target.value.replace(/\n/g, " ");
                      if (english) setEnglish("titleEn", value);
                      else fields.setTitle(value);
                    }}
                    onKeyDown={(event) => {
                      if (
                        event.key === "Enter" &&
                        !event.nativeEvent.isComposing &&
                        event.nativeEvent.keyCode !== 229
                      )
                        event.preventDefault();
                    }}
                    placeholder={english ? fields.title || "English title" : "成果標題"}
                    required={!english}
                    maxLength={300}
                    disabled={locked}
                    className="w-full resize-none bg-transparent text-[26px] leading-[1.2] font-bold tracking-tight text-pretty outline-none [field-sizing:content] placeholder:text-muted-foreground/40 disabled:opacity-100 sm:text-[34px]"
                  />
                </label>
                {english && (
                  <p className="mt-1 text-[13px] text-muted-foreground">沒填的欄位顯示中文原文。</p>
                )}

                <dl className={cn("mt-4 grid gap-0.5 text-[13px]", panelShown && "mb-6 sm:mb-8")}>
                  <PropertyRow label="狀態">
                    <span className="flex items-center gap-2">
                      <StatusText label={published ? "已發布" : "草稿"} tone="quiet" />
                      {item?.doiVerified && (
                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                          <BadgeCheck className="size-3.5" aria-hidden />
                          DOI 已核對
                        </span>
                      )}
                    </span>
                  </PropertyRow>
                  {item && (
                    <PropertyRow label="公開成果">
                      <span className="flex min-h-8 items-center gap-2.5">
                        <Switch
                          id="publication-showcase"
                          checked={item.showcased}
                          // Choosing the public selection is an editor's call.
                          disabled={
                            admin.switching.has(item.id) ||
                            busy ||
                            dirty ||
                            !hasLevel(admin.viewer?.level, "editor")
                          }
                          onCheckedChange={(next) => void actions.changeShowcase(item, next)}
                        />
                        <label
                          htmlFor="publication-showcase"
                          className="cursor-pointer text-muted-foreground"
                        >
                          {item.showcased
                            ? published
                              ? "已收錄"
                              : "已收錄，發布後顯示"
                            : "未收錄"}
                        </label>
                      </span>
                    </PropertyRow>
                  )}
                </dl>
                {/* The panel (or its sheet) is the one place to edit these; a summary stands in while it is closed. */}
                {!panelShown && <PublicationSummary admin={admin} onEdit={openPanel} />}

                {english && (!isPaper || fields.progress) && (
                  <div className="mb-5">
                    <label
                      htmlFor="publication-progress-en"
                      className="mb-1.5 block text-[13px] text-muted-foreground"
                    >
                      Status
                    </label>
                    <Input
                      id="publication-progress-en"
                      value={fields.english.progressEn}
                      onChange={(event) => setEnglish("progressEn", event.target.value)}
                      placeholder={fields.progress}
                      maxLength={200}
                      disabled={readOnly}
                      className="h-11 rounded-xl border-0 bg-muted/40 px-3.5 text-[15px] shadow-none focus:bg-muted/60 focus:inset-ring focus:inset-ring-ring/60 disabled:opacity-100"
                    />
                  </div>
                )}

                <label className="mb-6 block">
                  <span className="mb-1.5 block text-[13px] text-muted-foreground">
                    {english
                      ? isPaper
                        ? "Abstract"
                        : "Summary"
                      : isPaper
                        ? "論文摘要（選填）"
                        : "簡介"}
                  </span>
                  <textarea
                    value={english ? fields.english.summaryEn : fields.summary}
                    onChange={(event) =>
                      english
                        ? setEnglish("summaryEn", event.target.value)
                        : fields.setSummary(event.target.value)
                    }
                    maxLength={2000}
                    rows={2}
                    disabled={readOnly}
                    placeholder={english ? "Optional" : "一段話說明這項成果"}
                    className="w-full resize-none rounded-xl bg-muted/40 px-3.5 py-3 text-[15px] leading-relaxed outline-none [field-sizing:content] placeholder:text-muted-foreground/50 focus:bg-muted/60 focus:inset-ring focus:inset-ring-ring/60 disabled:opacity-100"
                  />
                </label>

                <span
                  id={english ? "publication-body-en-label" : "content-body-label"}
                  className="mb-1.5 block text-[13px] text-muted-foreground"
                >
                  {english ? (isPaper ? "Page content" : "Content") : bodyLabel}
                </span>
                {english ? (
                  <ContentEditor
                    key={`${item?.id ?? "new"}:${item?.version ?? 0}:en`}
                    value={fields.english.bodyEn}
                    onChange={(bodyEn) => setEnglish("bodyEn", bodyEn)}
                    disabled={readOnly}
                    onSourceModeChange={fields.setSourceOpen}
                    labelledBy="publication-body-en-label"
                    images
                  />
                ) : (
                  <ContentEditor
                    key={`${item?.id ?? "new"}:${item?.version ?? 0}`}
                    value={fields.body}
                    onChange={fields.setBody}
                    disabled={readOnly}
                    onSourceModeChange={fields.setSourceOpen}
                    images
                  />
                )}
              </m.div>
            </AnimatePresence>
          </div>
        </div>

        <aside
          id="publication-settings-panel"
          aria-label="成果設定"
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
                <PublicationSettings admin={admin} stack={settings} scroller={panelScroller} />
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
          <SheetTitle className="sr-only">成果設定</SheetTitle>
          <SheetDescription className="sr-only">
            類型、年份、出處、作者與操作紀錄。
          </SheetDescription>
          <PublicationSettings
            admin={admin}
            stack={settings}
            scroller={sheetScroller}
            onClose={() => setSheetOpen(false)}
          />
        </SheetContent>
      </Sheet>
      <PreviewDialog admin={admin} open={preview.visible} />
    </form>
  );
}
