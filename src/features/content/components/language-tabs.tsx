import { Plus } from "lucide-react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { localeNames } from "./post-settings";
import { type ContentStudio } from "@/features/content/hooks/use-content-studio";

/**
 * Language versions above the title: the current language is selected; the other opens its
 * draft, or starts one from this post.
 */
export function LanguageTabs({ studio }: { studio: ContentStudio }) {
  const { item, fields, status, actions } = studio;
  if (!item || studio.kind === "page") return null;
  const current = fields.post.locale;
  const versions = (["zh", "en"] as const).map((locale) => ({
    locale,
    translation: item.translations.find((entry) => entry.locale === locale),
  }));
  return (
    <div
      role="tablist"
      aria-label="語言版本"
      className="relative mb-5 inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 p-1"
    >
      {versions.map(({ locale, translation }) => {
        const selected = locale === current;
        const missing = !selected && !translation;
        return (
          <button
            key={locale}
            type="button"
            role="tab"
            aria-selected={selected}
            disabled={!selected && (status.busy || status.dirty || status.sourceOpen)}
            title={
              !selected && status.dirty
                ? "請先等待變更儲存"
                : !selected && translation
                  ? `${localeNames[locale]}版：${translation.status === "PUBLISHED" ? "已發布" : "草稿"}`
                  : undefined
            }
            onClick={() => {
              if (selected) return;
              if (translation) void actions.openItem(studio.kind, translation.id);
              else void actions.translate();
            }}
            className={cn(
              "relative flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] transition-colors disabled:opacity-50",
              selected ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {selected && (
              <motion.span
                layoutId="language-tab-pill"
                className="absolute inset-0 rounded-full bg-primary"
                transition={{ type: "spring", stiffness: 420, damping: 36 }}
              />
            )}
            <span className="relative flex items-center gap-1.5">
              {missing && <Plus className="size-3.5" aria-hidden />}
              {localeNames[locale]}
              {/* The other version's status stays in the tooltip; a colored dot read as noise. */}
              {!selected && translation && (
                <span className="sr-only">
                  （{translation.status === "PUBLISHED" ? "已發布" : "草稿"}）
                </span>
              )}
              {missing && <span className="sr-only">（建立翻譯版本）</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
