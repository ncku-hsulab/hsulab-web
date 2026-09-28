import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  BadgeCheck,
  BookMarked,
  CalendarDays,
  Check,
  Eye,
  FlaskConical,
  Globe2,
  History,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  Send,
  SlidersHorizontal,
  Undo2,
  UsersRound,
  X,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState, type ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/shared/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";
import { useMediaQuery } from "@/shared/hooks/use-media-query";
import { ContentEditor } from "@/features/rich-text/content-editor";
import { PropertyButton, PropertyRow } from "@/features/content/studio/content-editor-view";
import { Notice } from "@/features/workspace/shell/page";
import { useFocusMode } from "@/features/workspace/shell/workspace-shell";
import {
  SettingsChoices,
  SettingsGroup,
  SettingsRow,
  SettingsStack,
  useSettingsStack,
} from "@/features/workspace/ui/settings-stack";
import { StatusBadge } from "@/features/workspace/ui/status-badge";
import { typeLabels, type PublicationAdmin, type PublicationType } from "./use-publication-admin";
import { formatTaipei } from "@/features/workspace/ui/format-date";

function Field({
  label,
  htmlFor,
  hint,
  className,
  children,
}: {
  label: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className ? `grid gap-1.5 ${className}` : "grid gap-1.5"}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-pretty text-muted-foreground">{hint}</p>}
    </div>
  );
}

type View = "type" | "year" | "progress" | "source" | "authors" | "history";
const viewTitles: Record<View, string> = {
  type: "成果類型",
  year: "年份",
  progress: "進度與網址",
  source: "出處與 DOI",
  authors: "作者與參與者",
  history: "操作紀錄",
};
const historyNames: Record<string, string> = {
  create: "建立",
  update: "更新",
  publish: "發布",
  unpublish: "下架",
};

/**
 * Same shape as the blog editor: a sticky top bar, the title and properties on a plain
 * page, the writing area below, and the less frequent settings in a stacked panel (side
 * panel on wide screens, bottom sheet on phones).
 */
export function PublicationEditor({ admin }: { admin: PublicationAdmin }) {
  const { item, mode, fields, isPaper, readOnly, busy, dirty, notice, actions, preview } = admin;
  const [language, setLanguage] = useState<"zh" | "en">("zh");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  // A property row asks the settings panel to open one page; the nonce repeats a request.
  const [request, setRequest] = useState<{ view: View; nonce: number } | null>(null);
  const desktop = useMediaQuery("(min-width: 1024px)");
  const reduced = useReducedMotion();
  useFocusMode(true);
  const locked = busy || item?.status === "PUBLISHED";
  const english = language === "en";
  const bodyLabel = isPaper
    ? "成果補充說明"
    : fields.type === "RESEARCH_UPDATE"
      ? "近況與階段成果"
      : fields.type === "PROJECT"
        ? "計畫內容"
        : "研究內容";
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

  const settings = (onClose?: () => void, footer?: ReactNode) => (
    <PublicationSettings admin={admin} request={request} onClose={onClose} footer={footer} />
  );

  return (
    <form
      onSubmit={(event) => {
        // Year and venue live in the settings panel, where the browser cannot point at them.
        const missing: View | null = !/^\d{4}$/.test(fields.year.trim())
          ? "year"
          : isPaper && !fields.venue.trim()
            ? "source"
            : null;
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
      <div className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border/70 bg-card/90 px-2 backdrop-blur-md sm:px-4 lg:h-16">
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
            disabled={busy || dirty}
            title={dirty ? "請先儲存變更再發布" : undefined}
            onClick={() => void actions.changeStatus("publish")}
          >
            <Send />
            發布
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
            {notice && (
              <Notice tone={notice.tone} className="mb-5">
                {notice.text}
              </Notice>
            )}
            {item?.status === "PUBLISHED" && (
              <Notice tone="info" className="mb-5">
                先下架才能修改；下架後公開頁會立即停止顯示。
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
                      <PropertyButton onClick={() => openSettings("source")} muted={!fields.venue}>
                        {[fields.venue, fields.doi].filter(Boolean).join(" · ") ||
                          "期刊、會議或 DOI"}
                      </PropertyButton>
                    </PropertyRow>
                  )}
                  {(!isPaper || fields.progress || fields.projectUrl) && (
                    <PropertyRow label="進度">
                      <PropertyButton
                        onClick={() => openSettings("progress")}
                        muted={!fields.progress}
                      >
                        {fields.progress || "填寫目前階段"}
                      </PropertyButton>
                    </PropertyRow>
                  )}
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
                  {english ? "Content" : bodyLabel}
                </span>
                {english ? (
                  <ContentEditor
                    key={`${item?.id ?? "new"}:${item?.version ?? 0}:en`}
                    value={fields.english.bodyEn}
                    onChange={(bodyEn) => setEnglish("bodyEn", bodyEn)}
                    disabled={readOnly}
                    onSourceModeChange={fields.setSourceOpen}
                    labelledBy="publication-body-en-label"
                  />
                ) : (
                  <ContentEditor
                    key={`${item?.id ?? "new"}:${item?.version ?? 0}`}
                    value={fields.body}
                    onChange={fields.setBody}
                    disabled={readOnly}
                    onSourceModeChange={fields.setSourceOpen}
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
          className="max-h-[88dvh] gap-0 overflow-y-auto overscroll-contain rounded-t-[28px] border-0 bg-background px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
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

function PublicationSettings({
  admin,
  request,
  onClose,
  footer,
}: {
  admin: PublicationAdmin;
  request: { view: View; nonce: number } | null;
  onClose?: () => void;
  footer?: ReactNode;
}) {
  const { item, fields, isPaper, readOnly } = admin;
  const stack = useSettingsStack<View>();
  const [handled, setHandled] = useState<number | null>(null);
  if (request && request.nonce !== handled) {
    setHandled(request.nonce);
    if (stack.view !== request.view) stack.open(request.view);
  }
  const authorCount = fields.authors.filter(
    (author) => author.memberId || author.externalName,
  ).length;

  const root = (
    <div className="grid gap-5">
      <SettingsGroup title="屬性">
        <SettingsRow
          icon={FlaskConical}
          label="類型"
          value={typeLabels[fields.type]}
          onOpen={() => stack.open("type")}
        />
        <SettingsRow
          icon={CalendarDays}
          label={isPaper ? "發表年份" : "年度"}
          value={fields.year || "未填"}
          muted={!fields.year}
          onOpen={() => stack.open("year")}
        />
        {(!isPaper || fields.progress || fields.projectUrl) && (
          <SettingsRow
            icon={Globe2}
            label="進度與網址"
            value={fields.progress || "未填"}
            muted={!fields.progress}
            onOpen={() => stack.open("progress")}
          />
        )}
      </SettingsGroup>
      {(isPaper || fields.venue || fields.doi) && (
        <SettingsGroup title="出處">
          <SettingsRow
            icon={BookMarked}
            label="期刊與 DOI"
            value={fields.venue || "未填"}
            muted={!fields.venue}
            onOpen={() => stack.open("source")}
          />
        </SettingsGroup>
      )}
      <SettingsGroup title="人員">
        <SettingsRow
          icon={UsersRound}
          label={isPaper ? "作者" : "參與者"}
          value={authorCount ? `${authorCount} 位` : "尚未加入"}
          muted={!authorCount}
          onOpen={() => stack.open("authors")}
        />
      </SettingsGroup>
      {item && (
        <SettingsGroup title="紀錄">
          <SettingsRow
            icon={History}
            label="操作紀錄"
            value={`${item.history.length} 筆`}
            onOpen={() => stack.open("history")}
          />
        </SettingsGroup>
      )}
    </div>
  );

  const detail = (view: View): ReactNode => {
    switch (view) {
      case "type":
        return (
          <SettingsChoices
            label="成果類型"
            value={fields.type}
            disabled={readOnly}
            options={(Object.entries(typeLabels) as [PublicationType, string][]).map(
              ([value, label]) => ({ value, label }),
            )}
            onChange={(value) => fields.changeType(value)}
          />
        );
      case "year":
        return (
          <Field label={isPaper ? "發表年份" : "年度"} htmlFor="publication-year">
            <Input
              id="publication-year"
              type="number"
              inputMode="numeric"
              min={1800}
              max={2100}
              value={fields.year}
              onChange={(event) => fields.setYear(event.target.value)}
              required
              disabled={readOnly}
            />
          </Field>
        );
      case "progress":
        return (
          <div className="grid gap-4">
            <Field label="進度（純文字）" htmlFor="publication-progress">
              <Input
                id="publication-progress"
                value={fields.progress}
                maxLength={200}
                disabled={readOnly}
                onChange={(event) => fields.setProgress(event.target.value)}
                placeholder="填寫目前階段"
              />
            </Field>
            <Field
              label={`${fields.type === "PROJECT" ? "計畫網址" : "相關網址"}（選填）`}
              htmlFor="publication-url"
            >
              <Input
                id="publication-url"
                type="url"
                value={fields.projectUrl}
                maxLength={2048}
                disabled={readOnly}
                onChange={(event) => fields.setProjectUrl(event.target.value)}
                placeholder="https://"
              />
            </Field>
          </div>
        );
      case "source":
        return <PaperSource admin={admin} />;
      case "authors":
        return <Authors admin={admin} />;
      case "history":
        return (
          <ol className="grid gap-3 border-l border-border pl-4">
            {item?.history.map((event, index) => (
              <li key={`${event.version}:${index}`} className="text-[13px]">
                <strong className="font-medium">
                  {historyNames[event.action] ?? event.action}
                </strong>
                <span className="text-muted-foreground"> · 版本 {event.version}</span>
                <time dateTime={event.createdAt} className="block text-xs text-muted-foreground">
                  {formatTaipei(event.createdAt)}（台灣時間）
                </time>
              </li>
            ))}
          </ol>
        );
    }
  };

  return (
    <SettingsStack
      title="成果設定"
      titles={viewTitles}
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

function PaperSource({ admin }: { admin: PublicationAdmin }) {
  const { item, fields, busy, dirty, isPaper, actions } = admin;
  const locked = busy || item?.status === "PUBLISHED";
  const paper = fields.doiPaper;
  return (
    <div className="grid gap-4">
      <div className="grid gap-4">
        <Field label="期刊或會議名稱" htmlFor="publication-venue">
          <Input
            id="publication-venue"
            value={fields.venue}
            onChange={(event) => fields.setVenue(event.target.value)}
            required={isPaper}
            maxLength={300}
            disabled={locked}
          />
        </Field>
        <Field
          label="DOI（選填）"
          htmlFor="publication-doi"
          hint="未經核對的 DOI 不會在公開頁變成連結；不需 DOI 的會議論文可留空。"
        >
          <div className="flex gap-2">
            <Input
              id="publication-doi"
              value={fields.doi}
              onChange={(event) => {
                fields.setDoi(event.target.value);
                fields.setDoiPaper(null);
              }}
              placeholder="10.xxxx/xxxxx"
              maxLength={255}
              disabled={locked}
              className="font-mono text-sm"
            />
            <Button
              type="button"
              variant="outline"
              disabled={busy || !fields.doi}
              onClick={() => void actions.lookupDoi()}
            >
              {busy ? <Loader2 className="animate-spin" /> : <Search />}
              查詢
            </Button>
          </div>
        </Field>
      </div>
      {paper && (
        <section
          aria-label="Crossref 來源資料"
          className="rounded-2xl border border-primary/20 bg-accent/40 p-4"
        >
          <p className="text-xs text-muted-foreground">Crossref 來源資料 · 請與原文核對</p>
          <h3 className="mt-1.5 font-medium text-pretty">{paper.title}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {paper.year} · {paper.venue}
          </p>
          <p className="mt-1 text-sm">{paper.authors.join(", ")}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {item?.status !== "PUBLISHED" && (
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => void actions.applyDoiSuggestion()}
              >
                填入建議資料
              </Button>
            )}
            {item && !item.doiVerified && !dirty && paper.doi === item.doi && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void actions.verifyDoi()}
              >
                <BadgeCheck />
                確認核對此 DOI
              </Button>
            )}
            <Button type="button" size="sm" variant="ghost" asChild>
              <a
                href={`https://api.crossref.org/works/${encodeURIComponent(paper.doi)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Crossref 原始紀錄
                <ArrowUpRight />
              </a>
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}

function Authors({ admin }: { admin: PublicationAdmin }) {
  const { item, fields, busy, isPaper, members, people, actions } = admin;
  const locked = busy || item?.status === "PUBLISHED";
  const authors = fields.authors;
  return (
    <div className="@container">
      <p className="mb-3 text-xs text-pretty text-muted-foreground">
        {isPaper ? "依署名順序排列" : "選填，依顯示順序排列"}；可連結實驗室成員或填寫外部作者。
      </p>
      {people.state !== "ready" && (
        <Notice tone="warning" className="mb-3">
          成員名單暫時無法讀取；目前不能新增成員關聯。
        </Notice>
      )}
      {authors.length === 0 && (
        <p className="mb-3 text-sm text-muted-foreground">尚未加入參與者。</p>
      )}
      <ol className="grid gap-2" aria-label={isPaper ? "作者" : "參與者"}>
        {authors.map((author, index) => (
          <li
            key={index}
            className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-2 rounded-2xl border border-border bg-card p-2.5 @xl:grid-cols-[1.75rem_9.5rem_minmax(0,1fr)_auto]"
          >
            <span className="grid h-9 place-items-center font-mono text-xs text-muted-foreground pointer-coarse:h-11">
              {index + 1}
            </span>
            <Select
              value={author.memberId ? "member" : "external"}
              onValueChange={(value) =>
                actions.updateAuthor(
                  index,
                  value === "member"
                    ? { memberId: members[0]?.id ?? null, externalName: null }
                    : { memberId: null, externalName: "" },
                )
              }
              disabled={locked || (members.length === 0 && !author.memberId)}
            >
              <SelectTrigger aria-label={`第 ${index + 1} 位作者來源`} className="w-full bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="external">外部作者</SelectItem>
                {(members.length > 0 || author.memberId) && (
                  <SelectItem value="member">實驗室成員</SelectItem>
                )}
              </SelectContent>
            </Select>
            <div className="col-span-2 col-start-2 row-start-2 @xl:col-span-1 @xl:col-start-auto @xl:row-start-auto">
              {author.memberId ? (
                <Select
                  value={author.memberId}
                  onValueChange={(value) =>
                    actions.updateAuthor(index, { memberId: value, externalName: null })
                  }
                  disabled={locked}
                >
                  <SelectTrigger
                    aria-label={`第 ${index + 1} 位作者成員`}
                    className="w-full bg-card"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {!members.some((member) => member.id === author.memberId) && (
                      <SelectItem value={author.memberId}>
                        {item?.authors[index]?.displayName ?? "原成員"}
                      </SelectItem>
                    )}
                    {members.map((member) => (
                      <SelectItem key={member.id} value={member.id}>
                        {member.displayName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  aria-label={`第 ${index + 1} 位作者姓名`}
                  placeholder="作者姓名"
                  value={author.externalName ?? ""}
                  onChange={(event) =>
                    actions.updateAuthor(index, {
                      memberId: null,
                      externalName: event.target.value,
                    })
                  }
                  required
                  maxLength={180}
                  disabled={locked}
                  className="bg-card"
                />
              )}
            </div>
            <div className="col-start-3 row-start-1 flex justify-end gap-0.5 @xl:col-start-auto @xl:row-start-auto">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`將第 ${index + 1} 位作者上移`}
                disabled={locked || index === 0}
                onClick={() => actions.moveAuthor(index, -1)}
              >
                <ArrowUp />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`將第 ${index + 1} 位作者下移`}
                disabled={locked || index === authors.length - 1}
                onClick={() => actions.moveAuthor(index, 1)}
              >
                <ArrowDown />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`移除第 ${index + 1} 位作者`}
                className="text-muted-foreground hover:text-destructive"
                disabled={locked || (isPaper && authors.length === 1)}
                onClick={() =>
                  fields.setAuthors((previous) =>
                    previous.filter((_, position) => position !== index),
                  )
                }
              >
                <X />
              </Button>
            </div>
          </li>
        ))}
      </ol>
      {item?.status !== "PUBLISHED" && (
        <Button
          type="button"
          variant="outline"
          className="mt-3 w-full rounded-full border-dashed"
          disabled={busy || authors.length >= 100}
          onClick={() =>
            fields.setAuthors((previous) => [...previous, { memberId: null, externalName: "" }])
          }
        >
          <Plus />
          {isPaper ? "新增作者" : "新增參與者"}
        </Button>
      )}
    </div>
  );
}

function PreviewDialog({ admin, open }: { admin: PublicationAdmin; open: boolean }) {
  const { fields, memberNames, preview } = admin;
  return (
    <Dialog open={open} onOpenChange={(next) => !next && preview.close()}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 p-0 sm:max-w-3xl">
        <DialogHeader className="border-b border-border px-6 py-4 text-left">
          <DialogTitle className="flex items-center gap-2 text-sm font-medium">
            <Eye className="size-4 text-muted-foreground" />
            成果預覽
            <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs text-warning">
              不代表已發布
            </span>
          </DialogTitle>
          <DialogDescription className="sr-only">
            以公開頁面的排版檢視目前的成果內容。
          </DialogDescription>
        </DialogHeader>
        <article className="overflow-y-auto px-6 py-8 sm:px-10">
          <p className="text-xs text-muted-foreground">
            {typeLabels[fields.type]} · {fields.year}
            {fields.venue ? ` · ${fields.venue}` : ""}
          </p>
          <h2 className="mt-2 text-2xl leading-snug font-semibold tracking-tight text-pretty">
            {fields.title || "未命名發表物"}
          </h2>
          <p className="mt-2 text-sm">
            {fields.authors
              .map((author) =>
                author.memberId
                  ? (memberNames.get(author.memberId) ?? "成員")
                  : author.externalName || "未填作者",
              )
              .join(", ")}
          </p>
          <div className="mt-4 grid gap-1 text-sm text-muted-foreground">
            {fields.doi && <div>DOI：{fields.doi}</div>}
            {fields.progress && <div>進度：{fields.progress}</div>}
            {fields.projectUrl && <div>網址：{fields.projectUrl}</div>}
          </div>
          {fields.summary && <p className="mt-4 text-pretty">{fields.summary}</p>}
          <div className="rich-text mt-6" dangerouslySetInnerHTML={{ __html: preview.html }} />
        </article>
      </DialogContent>
    </Dialog>
  );
}
