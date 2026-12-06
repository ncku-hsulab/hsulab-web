import {
  BookMarked,
  CalendarDays,
  ChevronLeft,
  FlaskConical,
  Globe2,
  History,
  Link2,
  UsersRound,
  X,
} from "lucide-react";
import { AnimatePresence, m, useReducedMotion, type Variants } from "motion/react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChoiceRows } from "@ncku-hsulab/ui/choice-rows";
import { Input } from "@ncku-hsulab/ui/input";
import { FieldRow, insetControl, NavigationRow, Section, ValueRow } from "@ncku-hsulab/ui/list";
import { cn } from "@/lib/utils";
import {
  typeLabels,
  type PublicationAdmin,
  type PublicationType,
} from "@/features/publications/hooks/use-publication-admin";
import { formatTaipei } from "@/features/workspace/lib/format-date";
import { SlugField } from "@/features/workspace/components/slug-field";
import { hasLevel } from "@/features/auth/lib/website-level";
import { publicationSlugBase } from "@/lib/public-slug";
import { PaperSource } from "./paper-source";
import { Authors } from "./authors-editor";

export type View = "type" | "year" | "progress" | "source" | "authors" | "address" | "history";

export const viewTitles: Record<View, string> = {
  type: "成果類型",
  year: "年份",
  progress: "連結與進度",
  source: "出處與 DOI",
  authors: "作者與參與者",
  address: "公開網址",
  history: "操作紀錄",
};

export const historyNames: Record<string, string> = {
  create: "建立",
  update: "更新",
  publish: "發布",
  unpublish: "下架",
  "operator-import": "匯入書目",
  showcase: "收錄至公開成果",
  unshowcase: "取消收錄",
  "link-author": "關聯作者",
  "unlink-author": "取消作者關聯",
};

/**
 * The editor's settings, iOS Settings style: grouped rows with their values, each opening its
 * own page that slides in. The same component fills the desktop panel and the phone sheet.
 */
export function PublicationSettings({
  admin,
  request,
  onClose,
}: {
  admin: PublicationAdmin;
  /** A property row asked for this page: open it, or start on it when mounting. */
  request: { view: View; nonce: number } | null;
  /** The phone sheet's ✕; the desktop panel has its own toggle. */
  onClose?: () => void;
}) {
  const { item, fields, isPaper, readOnly } = admin;
  const [stack, setStack] = useState<{ view: View | null; direction: 1 | -1 }>(() => ({
    view: request?.view ?? null,
    direction: 1,
  }));
  const open = (view: View) => setStack({ view, direction: 1 });
  const back = () => setStack({ view: null, direction: -1 });
  const [handled, setHandled] = useState(request?.nonce ?? null);
  if (request && request.nonce !== handled) {
    setHandled(request.nonce);
    if (stack.view !== request.view) open(request.view);
  }
  const linkSummary = [
    fields.fullTextUrl && "全文",
    fields.codeUrl && "程式碼",
    fields.projectUrl && "網站",
    fields.progress,
  ]
    .filter(Boolean)
    .join("、");
  const authorCount = fields.authors.filter(
    (author) => author.memberId || author.externalName,
  ).length;

  const root = (
    <>
      <Section caption="屬性">
        <NavigationRow
          icon={FlaskConical}
          title="類型"
          value={typeLabels[fields.type]}
          onClick={() => open("type")}
        />
        <NavigationRow
          icon={CalendarDays}
          title={isPaper ? "發表年份" : "年度"}
          value={fields.year || "未填"}
          onClick={() => open("year")}
        />
        <NavigationRow
          icon={Globe2}
          title="連結與進度"
          value={<span className="line-clamp-1">{linkSummary || "未填"}</span>}
          onClick={() => open("progress")}
        />
        {(isPaper || fields.venue || fields.doi) && (
          <NavigationRow
            icon={BookMarked}
            title="出處"
            value={<span className="line-clamp-1">{fields.venue || "未填"}</span>}
            onClick={() => open("source")}
          />
        )}
      </Section>
      <Section caption="人員">
        <NavigationRow
          icon={UsersRound}
          title={isPaper ? "作者" : "參與者"}
          value={authorCount ? `${authorCount} 位` : "尚未加入"}
          onClick={() => open("authors")}
        />
      </Section>
      {item && (
        <Section caption="紀錄">
          {hasLevel(admin.viewer?.level, "editor") && (
            <NavigationRow
              icon={Link2}
              title="公開網址"
              value={<span className="font-mono text-[12px]">{fields.slug}</span>}
              onClick={() => open("address")}
            />
          )}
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

  const detail = (view: View): ReactNode => {
    switch (view) {
      case "type":
        return (
          <Section label="成果類型">
            <ChoiceRows
              name="publication-type"
              value={fields.type}
              options={(Object.entries(typeLabels) as [PublicationType, string][]).map(
                ([value, label]) => ({ value, label, disabled: readOnly }),
              )}
              onChange={(value) => fields.changeType(value)}
            />
          </Section>
        );
      case "year":
        return (
          <Section label={isPaper ? "發表年份" : "年度"}>
            <FieldRow id="publication-year" label={isPaper ? "發表年份" : "年度"}>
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
                className={cn(insetControl, "text-right tabular-nums")}
              />
            </FieldRow>
          </Section>
        );
      case "progress":
        return (
          <>
            <Section
              caption="連結"
              footer="全文：官方 PDF 或出版社頁面；沒有 DOI 時也會顯示，並帶進引用。"
            >
              <FieldRow id="publication-full-text" label="全文或出版頁" stacked>
                <Input
                  id="publication-full-text"
                  type="url"
                  value={fields.fullTextUrl}
                  maxLength={2048}
                  disabled={readOnly}
                  onChange={(event) => fields.setFullTextUrl(event.target.value)}
                  placeholder="https://"
                  className={insetControl}
                />
              </FieldRow>
              <FieldRow id="publication-code" label="程式碼" stacked>
                <Input
                  id="publication-code"
                  type="url"
                  value={fields.codeUrl}
                  maxLength={2048}
                  disabled={readOnly}
                  onChange={(event) => fields.setCodeUrl(event.target.value)}
                  placeholder="https://github.com/…"
                  className={insetControl}
                />
              </FieldRow>
              <FieldRow
                id="publication-url"
                label={fields.type === "PROJECT" ? "計畫網站" : "應用或專案網站"}
                stacked
              >
                <Input
                  id="publication-url"
                  type="url"
                  value={fields.projectUrl}
                  maxLength={2048}
                  disabled={readOnly}
                  onChange={(event) => fields.setProjectUrl(event.target.value)}
                  placeholder="https://"
                  className={insetControl}
                />
              </FieldRow>
            </Section>
            <Section caption="進度">
              <FieldRow id="publication-progress" label="目前階段" stacked>
                <Input
                  id="publication-progress"
                  value={fields.progress}
                  maxLength={200}
                  disabled={readOnly}
                  onChange={(event) => fields.setProgress(event.target.value)}
                  placeholder="純文字"
                  className={insetControl}
                />
              </FieldRow>
            </Section>
          </>
        );
      case "source":
        return <PaperSource admin={admin} />;
      case "authors":
        return <Authors admin={admin} />;
      case "address":
        return item ? (
          <SlugField
            label="公開網址"
            prefix="/zh/publications/"
            value={fields.slug}
            onChange={fields.setSlug}
            suggestion={publicationSlugBase(
              {
                year: Number(fields.year) || item.year,
                title: fields.title,
                titleEn: fields.english.titleEn,
              },
              item.id,
            )}
            suggestionLabel="依標題"
            disabled={readOnly}
          />
        ) : null;
      case "history":
        return (
          <Section label="操作紀錄">
            {item?.history.map((event, index) => (
              <ValueRow
                key={`${event.version}:${index}`}
                label={historyNames[event.action] ?? event.action}
                detail={`版本 ${event.version}`}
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
      title="成果設定"
      pageTitle={stack.view ? viewTitles[stack.view] : null}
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
 * that slide sideways while the panel's height follows. Package candidate (the content editor
 * has the same panel): a sheet or side panel with its own drill-in, which `SectionLayout` does
 * with URLs.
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
