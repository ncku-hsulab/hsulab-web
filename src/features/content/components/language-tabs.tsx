import { Plus } from "lucide-react";
import { Segmented } from "@ncku-hsulab/ui/segmented";
import { localeNames } from "./post-settings";
import { type ContentStudio } from "@/features/content/hooks/use-content-studio";

/**
 * Language versions above the title: the current language is chosen; the other opens its
 * draft, or starts one from this post (＋).
 */
export function LanguageTabs({ studio }: { studio: ContentStudio }) {
  const { item, fields, status, actions } = studio;
  if (!item || studio.kind === "page") return null;
  const current = fields.post.locale;
  // Switching waits until the edits here are saved.
  const blocked = status.busy || status.dirty || status.sourceOpen;
  const options = (["zh", "en"] as const).map((locale) => {
    const translation = item.translations.find((entry) => entry.locale === locale);
    const missing = locale !== current && !translation;
    return {
      value: locale,
      disabled: locale !== current && blocked,
      label: (
        <span className="flex items-center gap-1">
          {missing && <Plus className="size-3.5" aria-hidden />}
          {localeNames[locale]}
          {missing && <span className="sr-only">（建立翻譯版本）</span>}
          {translation && locale !== current && (
            <span className="sr-only">
              （{translation.status === "PUBLISHED" ? "已發布" : "草稿"}）
            </span>
          )}
        </span>
      ),
    };
  });
  return (
    <Segmented
      label="語言版本"
      size="sm"
      className="mb-5"
      value={current}
      options={options}
      onChange={(locale) => {
        if (locale === current) return;
        const translation = item.translations.find((entry) => entry.locale === locale);
        if (translation) void actions.openItem(studio.kind, translation.id);
        else void actions.translate();
      }}
    />
  );
}
