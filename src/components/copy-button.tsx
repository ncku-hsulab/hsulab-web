import type { ReactNode } from "react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n/use-i18n";

/**
 * Clipboard API first; the hidden-textarea copy covers browsers without it (plain HTTP) or
 * where it is refused (embedded views without the clipboard permission).
 */
async function writeClipboard(text: string) {
  if (navigator.clipboard?.writeText) {
    try {
      return await navigator.clipboard.writeText(text);
    } catch {
      /* Fall through to the textarea copy. */
    }
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  const copied = document.execCommand("copy");
  area.remove();
  if (!copied) throw new Error("Copy failed");
}

/**
 * Copies text in one click and confirms with a toast previewing what was copied. The text is
 * built only when clicked, so callers can read `location` or other client state lazily.
 * Needs a sonner Toaster on the page (the public layout mounts one).
 */
export function CopyButton({
  text,
  label,
  preview,
  className,
  children,
  onCopied,
}: {
  text: () => string;
  label: string;
  /** Toast description when the copied text's first line says little (e.g. BibTeX). */
  preview?: string;
  className?: string;
  /** Icon-only content; `label` then becomes the accessible name. */
  children?: ReactNode;
  /** Runs after a successful copy (e.g. to count shares). */
  onCopied?: () => void;
}) {
  const { t } = useI18n();
  const copy = async () => {
    const value = text();
    try {
      await writeClipboard(value);
      onCopied?.();
      const line = preview ?? value.split("\n")[0]!.trim();
      toast.success(t.site.copied, {
        description: line.length > 72 ? `${line.slice(0, 72)}…` : line,
      });
    } catch {
      toast.error(t.site.copyFailed, { description: label });
    }
  };
  return (
    <button
      type="button"
      className={className}
      onClick={() => void copy()}
      {...(children ? { "aria-label": label, title: label } : {})}
    >
      {children ?? label}
    </button>
  );
}
