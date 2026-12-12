import { type Editor } from "@tiptap/react";
import { CornerDownLeft, Link2, Type } from "lucide-react";
import { editingArea, trackEditorViewport } from "@/features/rich-text/lib/editor-viewport";
import { useLayoutEffect, useEffect, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";

export type LinkDraft = { href: string; text: string; from: number; to: number };

/** Common site pages, offered while the address is empty or starts with "/". */
const sitePages = [
  { href: "/research", label: "研究方向" },
  { href: "/publications", label: "出版品與成果" },
  { href: "/members", label: "成員" },
  { href: "/blogs", label: "部落格" },
  { href: "/news", label: "最新消息" },
];

/**
 * What people type into what a link needs: bare domains get https://, bare emails get
 * mailto:. Anything else is left for the safety check to accept or reject.
 */
export function normalizeHref(value: string) {
  const href = value.trim();
  if (!href || /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("/") || href.startsWith("#"))
    return href;
  if (/^[^\s@/]+@[^\s@/]+\.[a-z]{2,}$/i.test(href)) return `mailto:${href}`;
  if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#].*)?$/i.test(href)) return `https://${href}`;
  return href;
}

/**
 * Notion-style link editor anchored under the text: the address first (paste or pick a site
 * page), then the words that show. On phones it docks to the top of the visible area so the
 * keyboard never covers it.
 */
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
  onChange: (patch: Partial<Pick<LinkDraft, "href" | "text">>) => void;
  onApply: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [existing] = useState(() => Boolean(draft.href));
  const [position, setPosition] = useState<CSSProperties>({ top: 12, left: 12 });
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [inputRef]);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (panel.current && !panel.current.contains(event.target as Node)) onClose();
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [onClose]);
  useLayoutEffect(
    () =>
      trackEditorViewport(editor.view.dom, () => {
        if (editor.isDestroyed) return;
        const area = editingArea(null);
        const width = Math.min(352, area.right - area.left - 24);
        const fallback = {
          top: area.top + 12,
          left: area.left + 12,
          width,
          maxHeight: Math.max(0, area.bottom - area.top - 24),
        };
        if (area.right - area.left < 640)
          return setPosition({ ...fallback, width: area.right - area.left - 24 });
        const start = editor.view.coordsAtPos(draft.from);
        const end = editor.view.coordsAtPos(draft.to);
        const above = start.top - area.top - 20;
        const below = area.bottom - end.bottom - 20;
        if (Math.max(above, below) < 160 || start.top > area.bottom || end.bottom < area.top)
          return setPosition(fallback);
        const down = below >= 260 || below >= above;
        setPosition({
          width,
          maxHeight: down ? below : above,
          left: Math.max(area.left + 12, Math.min(start.left, area.right - width - 12)),
          ...(down ? { top: end.bottom + 8 } : { bottom: window.innerHeight - start.top + 8 }),
        });
      }),
    [editor, draft.from, draft.to],
  );

  const query = draft.href.trim();
  const pages =
    !query || query.startsWith("/")
      ? sitePages.filter((page) => page.href.startsWith(query || "/"))
      : [];
  const keys = (event: React.KeyboardEvent) => {
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    if (event.key === "Enter") {
      event.preventDefault();
      onApply();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    }
  };

  return (
    <div
      ref={panel}
      // Non-modal popover anchored to the text; a native <dialog> adds modal semantics.
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
      role="dialog"
      aria-label={existing ? "編輯連結" : "新增連結"}
      style={position}
      className={cn(
        "fixed z-50 rounded-2xl bg-popover p-2 shadow-float animate-in fade-in-0 zoom-in-95",
        "overflow-y-auto overscroll-contain motion-reduce:animate-none",
      )}
    >
      <div className="flex items-center gap-2 rounded-xl bg-muted/60 pr-1 pl-3 focus-within:bg-muted">
        <Link2 className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <input
          ref={inputRef}
          id="editor-link-url"
          aria-label="連結網址"
          type="text"
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          enterKeyHint="done"
          placeholder="貼上網址，或輸入 / 選站內頁面"
          value={draft.href}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "editor-link-error" : undefined}
          onChange={(event) => onChange({ href: event.target.value })}
          onBlur={(event) => {
            const normalized = normalizeHref(event.target.value);
            if (normalized !== event.target.value) onChange({ href: normalized });
          }}
          onKeyDown={keys}
          className="h-11 min-w-0 flex-1 bg-transparent text-base sm:text-[15px] outline-none placeholder:text-muted-foreground/70"
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => onApply()}
          className="flex h-9 shrink-0 items-center gap-1 rounded-lg bg-primary px-3 text-[13px] font-medium text-primary-foreground hover:bg-primary/90"
        >
          套用連結
          <CornerDownLeft className="size-3.5 max-sm:hidden" aria-hidden />
        </button>
      </div>
      {error && (
        <output
          id="editor-link-error"
          role="alert"
          className="mt-1.5 block px-2 text-xs text-destructive"
        >
          {error}
        </output>
      )}
      {pages.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1.5 px-1" aria-label="站內頁面">
          {pages.map((page) => (
            <button
              key={page.href}
              type="button"
              onClick={() => onChange({ href: page.href })}
              className={cn(
                "h-8 rounded-full px-3 text-[12.5px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground pointer-coarse:h-9",
                draft.href === page.href && "bg-accent text-accent-foreground",
              )}
            >
              {page.label}
            </button>
          ))}
        </div>
      )}
      <div className="mt-1.5 flex items-center gap-2 rounded-xl pr-1 pl-3 focus-within:bg-muted/60">
        <Type className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <input
          id="editor-link-text"
          aria-label="顯示文字"
          type="text"
          autoComplete="off"
          enterKeyHint="done"
          placeholder="顯示文字（留空則顯示網址）"
          value={draft.text}
          onChange={(event) => onChange({ text: event.target.value })}
          onKeyDown={keys}
          className="h-10 min-w-0 flex-1 bg-transparent text-base sm:text-sm outline-none placeholder:text-muted-foreground/70"
        />
      </div>
      <div className="mt-1 flex items-center justify-end gap-1 px-1 text-xs text-muted-foreground">
        <span className="mr-auto max-sm:hidden">Enter 套用 · Esc 取消</span>
        {existing && (
          <button
            type="button"
            onClick={() => onRemove()}
            className="rounded-md px-2.5 py-1.5 text-destructive hover:bg-destructive/10"
          >
            移除連結
          </button>
        )}
        <button
          type="button"
          onClick={() => onClose()}
          className="rounded-md px-2.5 py-1.5 hover:bg-muted"
        >
          取消
        </button>
      </div>
    </div>
  );
}
