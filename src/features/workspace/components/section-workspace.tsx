import { ArrowLeft, ChevronLeft, ChevronRight, Eye, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion, type Variants } from "motion/react";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useFocusMode } from "./workspace-shell";

export type WorkspaceSection = {
  id: string;
  label: string;
  icon: LucideIcon;
  description?: string;
  content: ReactNode;
  /** Short status on the right of the row (a count, "已填"). */
  meta?: string;
  /** Rows are grouped under these headings on phones. */
  group?: string;
};

const spring = { type: "spring" as const, stiffness: 420, damping: 40, mass: 0.9 };

/**
 * Editing workspace with sections. Wide screens: a top bar, a section rail, the section and an
 * optional live preview. Phones: a stacked navigator — an overview card with grouped rows,
 * and each section slides in with a back header, like the settings sheet.
 */
export function SectionWorkspace({
  title,
  subtitle,
  actions,
  sections,
  preview,
  previewTitle = "預覽",
  notice,
  hero,
  onBack,
  backLabel = "返回",
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  sections: WorkspaceSection[];
  preview?: ReactNode;
  previewTitle?: string;
  notice?: ReactNode;
  /** Overview card above the section list on phones and the rail on wide screens. */
  hero?: ReactNode;
  /** Sub-pages (a member being edited) get a back button and hide the phone chrome. */
  onBack?: () => void;
  backLabel?: string;
}) {
  const desktop = useMediaQuery("(min-width: 1024px)");
  const reduced = useReducedMotion();
  const [picked, setPicked] = useState<{ id: string | null; direction: 1 | -1 }>({
    id: null,
    direction: 1,
  });
  const [previewOpen, setPreviewOpen] = useState(false);
  useFocusMode(Boolean(onBack));
  // Wide screens always show a section; phones start on the overview.
  const activeId = picked.id ?? (desktop ? (sections[0]?.id ?? null) : null);
  const current = sections.find((section) => section.id === activeId) ?? null;
  const open = (id: string) => setPicked({ id, direction: 1 });
  const close = () => setPicked({ id: null, direction: -1 });

  const offset = reduced ? 0 : 40;
  const slide: Variants = {
    enter: (d: number) => ({ x: d * offset, opacity: 0 }),
    center: { x: 0, opacity: 1 },
    exit: (d: number) => ({ x: -d * offset, opacity: 0 }),
  };
  const groups = [...new Set(sections.map((section) => section.group ?? ""))];

  const sectionBody = current && (
    <section
      aria-labelledby={`section-${current.id}`}
      className="mx-auto w-full max-w-3xl px-4 pt-4 pb-28 sm:px-8 lg:py-8"
    >
      <h2 id={`section-${current.id}`} className="text-lg font-semibold max-lg:sr-only">
        {current.label}
      </h2>
      {current.description && (
        <p className="text-sm text-pretty text-muted-foreground lg:mt-1">{current.description}</p>
      )}
      <div className="mt-5">{current.content}</div>
    </section>
  );

  return (
    <div
      className={cn(
        "flex flex-col lg:h-dvh lg:overflow-hidden",
        onBack ? "min-h-dvh" : "min-h-[calc(100dvh-8rem-env(safe-area-inset-bottom))]",
      )}
    >
      <header
        className={cn(
          "sticky z-30 flex min-h-14 shrink-0 items-center gap-2 border-b border-border/70 bg-background/90 px-2 py-2 backdrop-blur-md sm:px-4 lg:static lg:min-h-16 lg:px-6",
          onBack ? "top-0" : "top-14 lg:top-0",
        )}
      >
        <AnimatePresence initial={false} mode="popLayout">
          {!desktop && current ? (
            <motion.div
              key="section-back"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.6 }}
              transition={spring}
            >
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={close}
                aria-label="返回總覽"
              >
                <ChevronLeft className="size-5" />
              </Button>
            </motion.div>
          ) : onBack ? (
            <motion.div key="page-back" initial={false} exit={{ opacity: 0, scale: 0.6 }}>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={onBack}
                aria-label={backLabel}
              >
                <ArrowLeft />
              </Button>
            </motion.div>
          ) : null}
        </AnimatePresence>
        <motion.div
          layout="position"
          transition={spring}
          className="relative min-w-0 flex-1 overflow-hidden px-1"
        >
          <AnimatePresence initial={false} mode="popLayout" custom={picked.direction}>
            <motion.div
              key={!desktop && current ? current.id : "root"}
              custom={picked.direction}
              variants={slide}
              initial="enter"
              animate="center"
              exit="exit"
              transition={spring}
            >
              {!desktop && current ? (
                <p className="truncate text-[15px] font-semibold">{current.label}</p>
              ) : (
                <>
                  {/* Top-level pages: the phone top bar already names the page. */}
                  <h1
                    className={cn(
                      "truncate text-[15px] font-semibold lg:text-lg",
                      !onBack && "max-lg:sr-only",
                    )}
                  >
                    {title}
                  </h1>
                  {subtitle && (
                    <p
                      className={cn(
                        "truncate text-muted-foreground",
                        onBack ? "text-xs" : "text-[13px] lg:text-xs",
                      )}
                    >
                      {subtitle}
                    </p>
                  )}
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </motion.div>
        {preview && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="xl:hidden"
            onClick={() => setPreviewOpen(true)}
            aria-label={previewTitle}
          >
            <Eye />
          </Button>
        )}
        {actions}
      </header>
      {notice && <div className="shrink-0 px-4 pt-3 lg:px-6">{notice}</div>}

      {desktop ? (
        <div className="flex min-h-0 flex-1">
          <nav
            aria-label="編輯區段"
            className="flex w-64 shrink-0 flex-col gap-1 overflow-y-auto border-r border-border px-3 py-4"
          >
            {hero && <div className="mb-3 px-1">{hero}</div>}
            {sections.map((section) => {
              const Icon = section.icon;
              const selected = section.id === current?.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  aria-current={selected ? "true" : undefined}
                  onClick={() => open(section.id)}
                  className={cn(
                    "relative flex h-10 shrink-0 items-center gap-2.5 rounded-full px-3.5 text-left text-sm whitespace-nowrap transition-colors",
                    selected
                      ? "font-medium text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {selected && (
                    <motion.span
                      layoutId="section-rail-pill"
                      className="absolute inset-0 rounded-full bg-primary"
                      transition={reduced ? { duration: 0 } : spring}
                    />
                  )}
                  <Icon className="relative size-4 shrink-0" aria-hidden />
                  <span className="relative flex-1">{section.label}</span>
                  {section.meta && (
                    <span
                      className={cn(
                        "relative text-xs tabular-nums",
                        selected ? "text-primary-foreground/75" : "text-muted-foreground",
                      )}
                    >
                      {section.meta}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
          <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">
            <AnimatePresence initial={false} mode="wait">
              <motion.div
                key={current?.id}
                initial={reduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.08 } }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              >
                {sectionBody}
              </motion.div>
            </AnimatePresence>
          </main>
          {preview && (
            <aside
              aria-label={previewTitle}
              className="hidden min-h-0 w-[360px] shrink-0 overflow-y-auto border-l border-border bg-muted/30 p-5 xl:block"
            >
              {preview}
            </aside>
          )}
        </div>
      ) : (
        <div className="relative flex-1 overflow-x-clip">
          <AnimatePresence initial={false} mode="popLayout" custom={picked.direction}>
            <motion.div
              key={current?.id ?? "overview"}
              custom={picked.direction}
              variants={slide}
              initial="enter"
              animate="center"
              exit="exit"
              transition={spring}
              className="w-full"
            >
              {current ? (
                sectionBody
              ) : (
                <div className="grid gap-5 px-4 pt-4 pb-28">
                  {hero}
                  {groups.map((group) => (
                    <section key={group || "default"} className="grid gap-1.5">
                      {group && (
                        <h2 className="px-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                          {group}
                        </h2>
                      )}
                      <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
                        {sections
                          .filter((section) => (section.group ?? "") === group)
                          .map((section) => {
                            const Icon = section.icon;
                            return (
                              <button
                                key={section.id}
                                type="button"
                                onClick={() => open(section.id)}
                                className="group flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors active:bg-muted"
                              >
                                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-accent-foreground">
                                  <Icon className="size-4" aria-hidden />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block text-sm font-medium">{section.label}</span>
                                  {section.description && (
                                    <span className="block truncate text-xs text-muted-foreground">
                                      {section.description}
                                    </span>
                                  )}
                                </span>
                                {section.meta && (
                                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                                    {section.meta}
                                  </span>
                                )}
                                <ChevronRight
                                  className="size-4 shrink-0 text-muted-foreground/60"
                                  aria-hidden
                                />
                              </button>
                            );
                          })}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      )}

      {preview && (
        <Sheet open={previewOpen} onOpenChange={setPreviewOpen}>
          <SheetContent side="right" className="w-[min(24rem,100vw)] overflow-y-auto">
            <SheetHeader>
              <SheetTitle>{previewTitle}</SheetTitle>
              <SheetDescription className="sr-only">目前內容在公開頁的樣子</SheetDescription>
            </SheetHeader>
            <div className="px-4 pb-6">{preview}</div>
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}
