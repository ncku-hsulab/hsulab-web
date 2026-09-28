import { type Editor } from "@tiptap/react";
import { Link2 } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";

export type LinkDraft = { href: string; from: number; to: number };

/** Notion-style inline link editor anchored under the selected text. */
export function LinkEditor({
  editor,
  draft,
  error,
  inputRef,
  disabled,
  onChange,
  onApply,
  onRemove,
  onClose,
}: {
  editor: Editor;
  draft: LinkDraft;
  error: string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  disabled: boolean;
  onChange: (href: string) => void;
  onApply: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [existing] = useState(() => Boolean(draft.href));
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [inputRef]);
  useEffect(() => {
    const outside = (event: MouseEvent) => {
      if (panel.current && !panel.current.contains(event.target as Node)) onClose();
    };
    document.addEventListener("mousedown", outside);
    return () => document.removeEventListener("mousedown", outside);
  }, [onClose]);
  let position: CSSProperties = { top: 120, left: 16 };
  try {
    const start = editor.view.coordsAtPos(draft.from);
    const end = editor.view.coordsAtPos(draft.to);
    const below = window.innerHeight - end.bottom > 180;
    position = {
      left: Math.max(12, Math.min(start.left, window.innerWidth - 332)),
      ...(below ? { top: end.bottom + 8 } : { bottom: window.innerHeight - start.top + 8 }),
    };
  } catch {
    /* Keep the fallback position. */
  }
  return (
    <div
      ref={panel}
      // Non-modal popover anchored to the text; a native <dialog> adds modal semantics.
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
      role="dialog"
      aria-label="編輯連結"
      style={position}
      className="fixed z-50 w-[min(20rem,calc(100vw-1.5rem))] rounded-xl border border-border bg-popover p-2 shadow-float animate-in fade-in-0 zoom-in-95"
    >
      <div className="flex items-center gap-1.5">
        <Link2 className="ml-1.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <input
          ref={inputRef}
          id="editor-link-url"
          aria-label="連結網址"
          type="text"
          inputMode="url"
          autoComplete="off"
          placeholder="貼上網址，或輸入 /publications"
          value={draft.href}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "editor-link-error" : undefined}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              onApply();
            }
            if (event.key === "Escape") {
              event.preventDefault();
              onClose();
            }
          }}
          className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/70"
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => onApply()}
          className="h-8 shrink-0 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90"
        >
          套用連結
        </button>
      </div>
      {error && (
        <output
          id="editor-link-error"
          role="alert"
          className="mt-1.5 block px-1.5 text-xs text-destructive"
        >
          {error}
        </output>
      )}
      <div className="mt-1.5 flex items-center justify-between border-t border-border px-1 pt-1.5 text-xs text-muted-foreground">
        <span>Enter 套用 · Esc 取消</span>
        <span className="flex gap-1">
          {existing && (
            <button
              type="button"
              onClick={() => onRemove()}
              className="rounded-md px-2 py-1 text-destructive hover:bg-destructive/10"
            >
              移除連結
            </button>
          )}
          <button
            type="button"
            onClick={() => onClose()}
            className="rounded-md px-2 py-1 hover:bg-muted"
          >
            取消
          </button>
        </span>
      </div>
    </div>
  );
}
