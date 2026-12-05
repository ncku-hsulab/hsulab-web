import {
  ArrowLeft,
  BadgeCheck,
  Check,
  Eye,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  Send,
  SlidersHorizontal,
  Undo2,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useMediaQuery } from "@/hooks/use-media-query";
import { ContentEditor } from "@/features/rich-text/components/content-editor";
import { PropertyButton, PropertyRow } from "@/features/content/components/content-editor-view";
import { Notice } from "@/features/workspace/components/page-layout";
import { SignInAgainNotice } from "@/features/workspace/components/sign-in-again";
import { useFocusMode } from "@/features/workspace/components/workspace-shell";
import { StatusBadge } from "@/features/workspace/components/status-badge";
import {
  typeLabels,
  type PublicationAdmin,
} from "@/features/publications/hooks/use-publication-admin";
import { Field, softInput } from "./field";
import { PreviewDialog } from "./preview-dialog";
import { PublicationSettings, View } from "./publication-settings";
import { hasLevel } from "@/features/auth/lib/website-level";
import { PublicationDeletion } from "./publication-deletion";

/**
 * Same shape as the blog editor: a sticky top bar, the title and properties on a plain
 * page, the writing area below, and the less frequent settings in a stacked panel (side
 * panel on wide screens, bottom sheet on phones).
 */
export function PublicationEditor({ admin }: { admin: PublicationAdmin }) {
  const { item, mode, fields, isPaper, readOnly, busy, dirty, notice, actions, preview } = admin;
  const [language, setLanguage] = useState<"zh" | "en">("zh");
  // Opened from an author chip in the list: start on the author list (sheet on phones).
  const [sheetOpen, setSheetOpen] = useState(
    () =>
      admin.openSection === "authors" &&
      typeof window !== "undefined" &&
      !window.matchMedia("(min-width: 1024px)").matches,
  );
  const [panelOpen, setPanelOpen] = useState(true);
  // A property row asks the settings panel to open one page; the nonce repeats a request.
  const [request, setRequest] = useState<{ view: View; nonce: number } | null>(() =>
    admin.openSection === "authors" ? { view: "authors", nonce: 1 } : null,
  );
  const desktop = useMediaQuery("(min-width: 1024px)");
  const reduced = useReducedMotion();
  useFocusMode(true);
  const locked = busy || item?.status === "PUBLISHED";
  const english = language === "en";
  const bodyLabel = isPaper
    ? "頁面內容"
    : fields.type === "RESEARCH_UPDATE"
      ? "近況與階段成果"
      : fields.type === "PROJECT"
        ? "計畫內容"
        : "研究內容";
  const links = [
    fields.fullTextUrl && "全文",
    fields.codeUrl && "程式碼",
    fields.projectUrl && "網站",
    fields.progress,
  ]
    .filter(Boolean)
    .join("、");
  const authorNames = fields.authors
    .map((author) =>
      author.memberId
        ? (admin.memberNames.get(author.memberId) ?? "成員")
        : author.externalName || "",
    )
    .filter(Boolean);
  const openSettings = (view: View) => {
    setRequest((previous) => ({ view, nonce: (previous?.nonce ?? 0) + 1 }));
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

  const settings = (onClose?: () => void, footer?: ReactNode) => (
    <PublicationSettings admin={admin} request={request} onClose={onClose} footer={footer} />
  );

  return (
    <form
      onSubmit={(event) => {
        const missing = missingSetting();
        if (missing) {
          event.preventDefault();
          openSettings(missing);
          return;
        }
        void actions.save(event);
      }}
      aria-label={mode === "create" ? "新增成果" : "編輯成果"}
      className="flex min-h-dvh flex-col bg-card"
    >
      <div className="sticky top-0 z-30 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center gap-2 border-b border-border/70 bg-card/90 px-2 pt-[env(safe-area-inset-top)] backdrop-blur-md sm:px-4 lg:h-16 lg:pt-0">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={busy}
              onClick={() => void actions.backToList()}
              aria-label="返回成果列表"
            >
              <ArrowLeft />
            </Button>
          </TooltipTrigger>
          <TooltipContent>返回成果列表</TooltipContent>
        </Tooltip>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] text-muted-foreground">
            研究與成果
            <span className="mx-1.5 text-border">/</span>
            <span className="text-foreground">
              {item ? fields.title || "未命名" : `新增${typeLabels[fields.type]}`}
            </span>
          </p>
          <p
            className={cn(
              "flex items-center gap-1.5 truncate text-xs",
              dirty ? "text-warning" : "text-muted-foreground",
            )}
          >
            {dirty ? (
              <>
                <span className="size-1.5 rounded-full bg-warning" aria-hidden />
                有尚未儲存的變更
              </>
            ) : item?.status === "PUBLISHED" ? (
              <span className="text-success">已發布 · 唯讀</span>
            ) : item ? (
              `草稿 · 版本 ${item.version}`
            ) : (
              "填好標題與年份後建立草稿"
            )}
          </p>
        </div>
        {item && (
          <PublicationDeletion menu={false} id={item.id} onComplete={actions.afterDeletion} />
        )}
        <Button
          type="button"
          variant="ghost"
          className="hidden sm:inline-flex"
          disabled={busy || fields.sourceOpen}
          onClick={() => void actions.preview()}
        >
          <Eye />
          預覽
        </Button>
        {(!item || item.status === "DRAFT") && (item ? dirty : true) && (
          <Button
            type="submit"
            data-tour={item ? undefined : "publication-create"}
            variant={item ? "outline" : "default"}
            disabled={busy || fields.sourceOpen}
          >
            {busy && !item ? <Loader2 className="animate-spin" /> : <Check />}
            <span className={cn(item && "max-sm:sr-only")}>{item ? "儲存" : "建立草稿"}</span>
          </Button>
        )}
        {item?.status === "DRAFT" && (
          <Button
            type="button"
            data-tour="publication-publish"
            disabled={busy || fields.sourceOpen}
            onClick={(event) => {
              // Saving first needs the same fields a save does; the form checks the rest.
              const missing = dirty ? missingSetting() : null;
              if (missing) return openSettings(missing);
              if (dirty && !event.currentTarget.form?.reportValidity()) return;
              void actions.changeStatus("publish");
            }}
          >
            <Send />
            {dirty ? "儲存並發布" : "發布"}
          </Button>
        )}
        {item?.status === "PUBLISHED" && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void actions.changeStatus("unpublish")}
          >
            <Undo2 />
            下架
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="hidden lg:inline-flex"
          onClick={() => setPanelOpen((open) => !open)}
          aria-expanded={panelOpen}
          aria-controls="publication-settings-panel"
          aria-label={panelOpen ? "收合設定面板" : "展開設定面板"}
        >
          {panelOpen ? <PanelRightClose /> : <PanelRightOpen />}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="lg:hidden"
          onClick={() => {
            setRequest(null);
            setSheetOpen(true);
          }}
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
        <div className="min-w-0">
          <div className="mx-auto w-full max-w-[760px] px-5 pt-6 pb-10 sm:px-16 sm:pt-12 lg:px-20 [--editor-min-height:calc(100dvh-30rem)] sm:[--editor-bleed:3.25rem]">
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
            {/* Opened to link an author, the panel already says what can change. */}
            {item?.status === "PUBLISHED" && admin.openSection !== "authors" && (
              <Notice tone="info" className="mb-5">
                已發布：可直接把作者關聯到成員；其他修改要先下架，下架後公開頁會立即停止顯示。
              </Notice>
            )}
            {fields.sourceOpen && (
              <Notice tone="warning" className="mb-5">
                套用 HTML 來源後才能儲存或預覽。
              </Notice>
            )}

            <div
              role="tablist"
              aria-label="語言版本"
              className="mb-5 inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 p-1"
            >
              {(["zh", "en"] as const).map((locale) => {
                const selected = language === locale;
                const filled =
                  locale === "zh" ||
                  Boolean(
                    fields.english.titleEn || fields.english.summaryEn || fields.english.bodyEn,
                  );
                return (
                  <button
                    key={locale}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    disabled={fields.sourceOpen && !selected}
                    onClick={() => setLanguage(locale)}
                    className={cn(
                      "relative flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] transition-colors disabled:opacity-50",
                      selected
                        ? "text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {selected && (
                      <motion.span
                        layoutId="publication-language-pill"
                        className="absolute inset-0 rounded-full bg-primary"
                        transition={
                          reduced
                            ? { duration: 0 }
                            : { type: "spring", stiffness: 420, damping: 36 }
                        }
                      />
                    )}
                    <span className="relative flex items-center gap-1.5">
                      {locale === "zh" ? "中文" : "English"}
                      {locale === "en" && !selected && (
                        <span
                          className={cn(
                            "size-1.5 rounded-full",
                            filled ? "bg-success" : "bg-muted-foreground/40",
                          )}
                          aria-label={filled ? "已填寫" : "尚未填寫"}
                        />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            <AnimatePresence initial={false} mode="wait">
              <motion.div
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
                    value={english ? fields.english.titleEn : fields.title}
                    onChange={(event) => {
                      const value = event.target.value.replace(/\n/g, " ");
                      if (english) setEnglish("titleEn", value);
                      else fields.setTitle(value);
                    }}
                    onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
                    placeholder={english ? fields.title || "English title" : "成果標題"}
                    required={!english}
                    maxLength={300}
                    disabled={locked}
                    className="w-full resize-none bg-transparent text-[26px] leading-[1.2] font-bold tracking-tight text-pretty outline-none [field-sizing:content] placeholder:text-muted-foreground/40 disabled:opacity-100 sm:text-[34px]"
                  />
                </label>
                {english && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    英文網站使用；沒填的欄位顯示中文原文，標題本來就是英文時可以留空。
                  </p>
                )}

                <dl className="mt-4 mb-6 grid gap-1 border-b border-border pb-5 text-[13px]">
                  <PropertyRow label="狀態">
                    <span className="flex items-center gap-2">
                      <StatusBadge status={item?.status ?? "DRAFT"} />
                      {item?.doiVerified && (
                        <span className="inline-flex items-center gap-1 text-xs text-success">
                          <BadgeCheck className="size-3.5" />
                          DOI 已核對
                        </span>
                      )}
                    </span>
                  </PropertyRow>
                  {item && (
                    <PropertyRow label="公開成果">
                      <span className="flex items-center gap-2.5">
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
                          className="cursor-pointer text-muted-foreground select-none"
                        >
                          {item.showcased
                            ? item.status === "PUBLISHED"
                              ? "已收錄，公開成果頁可見"
                              : "已收錄，發布後顯示"
                            : "未收錄，只在作者的成員頁"}
                        </label>
                      </span>
                    </PropertyRow>
                  )}
                  <PropertyRow label="類型">
                    <PropertyButton onClick={() => openSettings("type")}>
                      {typeLabels[fields.type]}
                    </PropertyButton>
                  </PropertyRow>
                  <PropertyRow label={isPaper ? "發表年份" : "年度"}>
                    <PropertyButton onClick={() => openSettings("year")} muted={!fields.year}>
                      {fields.year || "未填"}
                    </PropertyButton>
                  </PropertyRow>
                  {(isPaper || fields.venue || fields.doi) && (
                    <PropertyRow label="出處">
                      <PropertyButton
                        onClick={() => openSettings("source")}
                        muted={!fields.venue}
                        tour="publication-source"
                      >
                        {[fields.venue, fields.doi].filter(Boolean).join(" · ") ||
                          "期刊、會議或 DOI"}
                      </PropertyButton>
                    </PropertyRow>
                  )}
                  <PropertyRow label={isPaper ? "連結" : "連結與進度"}>
                    <PropertyButton onClick={() => openSettings("progress")} muted={!links}>
                      {links || (isPaper ? "全文、程式碼或網站" : "填寫目前階段")}
                    </PropertyButton>
                  </PropertyRow>
                  <PropertyRow label={isPaper ? "作者" : "參與者"}>
                    <PropertyButton
                      onClick={() => openSettings("authors")}
                      muted={!authorNames.length}
                    >
                      {authorNames.length
                        ? authorNames.slice(0, 3).join("、") +
                          (authorNames.length > 3 ? ` 等 ${authorNames.length} 位` : "")
                        : "尚未加入"}
                    </PropertyButton>
                  </PropertyRow>
                </dl>

                {english && (!isPaper || fields.progress) && (
                  <Field label="Status" htmlFor="publication-progress-en" className="mb-5">
                    <Input
                      id="publication-progress-en"
                      value={fields.english.progressEn}
                      onChange={(event) => setEnglish("progressEn", event.target.value)}
                      placeholder={fields.progress}
                      maxLength={200}
                      disabled={readOnly}
                      className={softInput}
                    />
                  </Field>
                )}

                <label className="mb-6 block">
                  <span className="mb-1.5 block text-xs font-medium text-muted-foreground">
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
                    className="w-full resize-none rounded-xl bg-muted/40 px-3.5 py-3 text-[15px] leading-relaxed outline-none [field-sizing:content] placeholder:text-muted-foreground/50 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-100"
                  />
                </label>

                <span
                  id={english ? "publication-body-en-label" : "content-body-label"}
                  className="mb-1.5 block text-xs font-medium text-muted-foreground"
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
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        <aside
          id="publication-settings-panel"
          aria-label="成果設定"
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
                {settings()}
              </motion.div>
            )}
          </AnimatePresence>
        </aside>
      </div>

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
          <SheetTitle className="sr-only">成果設定</SheetTitle>
          <SheetDescription className="sr-only">
            類型、年份、出處、作者與操作紀錄。
          </SheetDescription>
          {settings(
            () => setSheetOpen(false),
            <Button
              type="button"
              variant="outline"
              className="mt-5 w-full rounded-full sm:hidden"
              disabled={busy || fields.sourceOpen}
              onClick={() => {
                setSheetOpen(false);
                void actions.preview();
              }}
            >
              <Eye />
              預覽
            </Button>,
          )}
        </SheetContent>
      </Sheet>
      <PreviewDialog admin={admin} open={preview.visible} />
    </form>
  );
}
