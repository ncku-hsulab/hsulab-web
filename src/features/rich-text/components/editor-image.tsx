import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { ImageOff, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { contentImageLimits } from "@/features/rich-text/lib/content-images";
import { takeAltPrompt } from "@/features/rich-text/lib/image-upload";
import { cn } from "@/lib/utils";

/**
 * An uploaded image in the editor with its alternative text right under it. Freshly uploaded
 * images focus the field, so the writer describes the image straight away; an empty field is
 * marked, because publishing needs it.
 */
export function ImageView({ node, updateAttributes, deleteNode, selected, editor }: NodeViewProps) {
  const src = typeof node.attrs.src === "string" ? node.attrs.src : "";
  const alt = typeof node.attrs.alt === "string" ? node.attrs.alt : "";
  const width = Number(node.attrs.width) || undefined;
  const height = Number(node.attrs.height) || undefined;
  const input = useRef<HTMLInputElement>(null);
  const [broken, setBroken] = useState(false);
  const hint = useId();
  const missing = !alt.trim();
  useEffect(() => {
    if (src && takeAltPrompt(src)) input.current?.focus({ preventScroll: false });
  }, [src]);
  return (
    <NodeViewWrapper
      as="figure"
      className="editor-image my-6 grid justify-items-center gap-2"
      data-selected={selected ? "" : undefined}
    >
      <div
        className={cn(
          "relative max-w-full overflow-hidden rounded-2xl bg-muted transition-shadow",
          selected && "ring-2 ring-primary ring-offset-2 ring-offset-background",
        )}
        data-drag-handle
      >
        {broken ? (
          <div className="grid aspect-video w-[min(32rem,80vw)] place-items-center gap-1 text-center text-sm text-muted-foreground">
            <ImageOff className="size-6" aria-hidden />
            <span>圖片無法載入（可能已被移除）</span>
          </div>
        ) : (
          <img
            src={src}
            alt={alt}
            width={width}
            height={height}
            draggable={false}
            onError={() => setBroken(true)}
            className="block h-auto max-h-[70vh] w-auto max-w-full object-contain"
          />
        )}
      </div>
      <div
        contentEditable={false}
        className="flex w-full max-w-[min(100%,40rem)] items-center gap-2"
      >
        <label className="min-w-0 flex-1">
          <span className="sr-only">替代文字</span>
          <input
            ref={input}
            value={alt}
            maxLength={contentImageLimits.altChars}
            disabled={!editor.isEditable}
            aria-describedby={hint}
            aria-invalid={missing || undefined}
            placeholder="替代文字：描述這張圖片的內容"
            onChange={(event) => updateAttributes({ alt: event.target.value || null })}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === "Escape") {
                event.preventDefault();
                editor.commands.focus();
              }
            }}
            className={cn(
              "h-9 w-full rounded-lg bg-muted/60 px-3 text-center text-sm outline-none placeholder:text-muted-foreground/80 focus:bg-muted focus-visible:inset-ring focus-visible:inset-ring-ring/60 pointer-coarse:h-11",
              missing && "bg-warning-soft/70 placeholder:text-warning",
            )}
          />
        </label>
        {editor.isEditable && (
          <button
            type="button"
            aria-label="移除圖片"
            title="移除圖片"
            onClick={() => deleteNode()}
            className="grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive pointer-coarse:size-11"
          >
            <Trash2 className="size-4" aria-hidden />
          </button>
        )}
      </div>
      <p id={hint} className={cn("text-xs", missing ? "text-warning" : "sr-only")}>
        {missing ? "發布前需要替代文字，讓看不到圖片的讀者也知道內容。" : "替代文字已填寫。"}
      </p>
    </NodeViewWrapper>
  );
}
