import { Eye, type LucideIcon } from "lucide-react";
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

export type WorkspaceSection = {
  id: string;
  label: string;
  icon: LucideIcon;
  description?: string;
  content: ReactNode;
  /** Small status text next to the label (e.g. a count). */
  meta?: string;
};

/**
 * Full-height editing workspace: header with actions, a section list (tab rail on phones),
 * one scrolling content pane and an optional live preview. The page itself never scrolls.
 */
export function SectionWorkspace({
  title,
  subtitle,
  actions,
  sections,
  preview,
  previewTitle = "預覽",
  notice,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  sections: WorkspaceSection[];
  preview?: ReactNode;
  previewTitle?: string;
  notice?: ReactNode;
}) {
  const [active, setActive] = useState(sections[0]?.id ?? "");
  const [previewOpen, setPreviewOpen] = useState(false);
  const current = sections.find((section) => section.id === active) ?? sections[0];
  return (
    <div className="flex h-[calc(100dvh-8rem-env(safe-area-inset-bottom))] flex-col overflow-hidden lg:h-dvh">
      <header className="flex min-h-14 shrink-0 items-center gap-3 border-b border-border px-4 py-2 lg:min-h-16 lg:px-6">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold max-lg:sr-only lg:text-lg">{title}</h1>
          {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        {preview && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="xl:hidden"
            onClick={() => setPreviewOpen(true)}
          >
            <Eye />
            <span className="max-sm:sr-only">{previewTitle}</span>
          </Button>
        )}
        {actions}
      </header>
      {notice && <div className="shrink-0 px-4 pt-3 lg:px-6">{notice}</div>}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <nav
          aria-label="編輯區段"
          className="no-scrollbar flex shrink-0 gap-1 overflow-x-auto overflow-y-hidden border-b border-border px-3 py-2 lg:w-56 lg:flex-col lg:overflow-visible lg:border-r lg:border-b-0 lg:px-3 lg:py-4"
        >
          {sections.map((section) => {
            const Icon = section.icon;
            return (
              <button
                key={section.id}
                type="button"
                aria-current={section.id === current?.id ? "true" : undefined}
                onClick={() => setActive(section.id)}
                className="flex h-10 shrink-0 items-center gap-2.5 rounded-lg px-3 text-left text-sm whitespace-nowrap text-muted-foreground transition-colors hover:bg-muted hover:text-foreground aria-[current=true]:bg-accent aria-[current=true]:font-medium aria-[current=true]:text-accent-foreground"
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                <span className="flex-1">{section.label}</span>
                {section.meta && (
                  <span className="text-xs text-muted-foreground tabular-nums">{section.meta}</span>
                )}
              </button>
            );
          })}
        </nav>
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">
          {current && (
            <section
              aria-labelledby={`section-${current.id}`}
              className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-8 lg:py-8"
            >
              <h2 id={`section-${current.id}`} className="text-lg font-semibold">
                {current.label}
              </h2>
              {current.description && (
                <p className="mt-1 text-sm text-pretty text-muted-foreground">
                  {current.description}
                </p>
              )}
              <div className="mt-5">{current.content}</div>
            </section>
          )}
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
      {preview && (
        <Sheet open={previewOpen} onOpenChange={setPreviewOpen}>
          <SheetContent side="right" className={cn("w-[min(24rem,100vw)] overflow-y-auto")}>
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
