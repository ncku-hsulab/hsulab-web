import type { Editor } from "@tiptap/react";
import type { Node as PmNode } from "@tiptap/pm/model";
import { ArrowDown, ArrowUp, Copy, GripVertical, Trash2, type LucideIcon } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { Popover, PopoverAnchor, PopoverContent } from "@ncku-hsulab/ui/popover";
import type { attachBlockReorder } from "@/features/rich-text/lib/editor-block-reorder";
import { MenuRow } from "./insert-menu";

export type Block = { node: PmNode; pos: number };
export type BlockType = { label: string; icon: LucideIcon; apply: (editor: Editor) => void };

/** Move a top-level block one place up or down (keyboard and menu alternative to dragging). */
function moveBlock(editor: Editor, block: Block, step: -1 | 1) {
  const { doc } = editor.state;
  const index = doc.resolve(block.pos).index(0);
  const swap = index + step;
  if (swap < 0 || swap >= doc.childCount) return;
  const node = doc.child(index);
  const tr = editor.state.tr.delete(block.pos, block.pos + node.nodeSize);
  let insertAt = 0;
  for (let i = 0; i < swap; i++) insertAt += tr.doc.child(i).nodeSize;
  tr.insert(insertAt, node);
  editor.view.dispatch(tr.scrollIntoView());
  editor.commands.focus();
  editor.commands.setTextSelection(Math.min(insertAt + 1, editor.state.doc.content.size));
}

/**
 * The block handle: press and drag to reorder (mouse, pen or touch), tap or Enter for the
 * block menu (convert, move, duplicate, delete).
 */
export function BlockGrip({
  editor,
  block,
  reorder,
  blockTypes,
  touch = false,
  style,
  className,
  onMenuChange,
}: {
  editor: Editor;
  block: Block | null;
  reorder: { current: ReturnType<typeof attachBlockReorder> | null };
  blockTypes: BlockType[];
  touch?: boolean;
  style?: CSSProperties;
  className?: string;
  onMenuChange?: (open: boolean) => void;
}) {
  const [menu, setMenuState] = useState<Block | null>(null);
  const setMenu = (next: Block | null) => {
    setMenuState(next);
    onMenuChange?.(Boolean(next));
  };
  const index = block ? editor.state.doc.resolve(block.pos).index(0) : -1;
  const last = editor.state.doc.childCount - 1;
  const run = (action: (target: Block) => void) => () => {
    if (menu) action(menu);
    setMenu(null);
  };

  return (
    <Popover open={Boolean(menu)} onOpenChange={(open) => !open && setMenu(null)}>
      <PopoverAnchor asChild>
        <button
          type="button"
          data-block-grip=""
          aria-label="拖曳移動，或點選開啟區塊選單"
          title="拖曳移動 · 點選開啟選單"
          style={style}
          onPointerDown={(event) => {
            if (!block) return;
            // Keep the caret (and the phone keyboard) where it is.
            event.preventDefault();
            reorder.current?.begin(event, block.pos, () => setMenu(block));
          }}
          // Keyboard activation only; pointer taps are handled by the drag engine.
          onClick={(event) => event.detail === 0 && block && setMenu(block)}
          className={cn(
            "grid cursor-grab touch-none place-items-center rounded text-muted-foreground/70 transition-colors select-none hover:bg-muted hover:text-foreground active:cursor-grabbing",
            touch
              ? "relative h-8 w-5 rounded-md before:absolute before:-inset-x-2.5 before:-inset-y-1.5 before:content-['']"
              : "h-6 w-5",
            className,
          )}
        >
          <GripVertical className="size-4" />
        </button>
      </PopoverAnchor>
      <PopoverContent
        side={touch ? "bottom" : "left"}
        align="start"
        collisionPadding={{ top: 76, bottom: 12, left: 12, right: 12 }}
        className="max-h-(--radix-popover-content-available-height) w-56 overflow-y-auto overscroll-contain p-1.5"
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <p className="px-2 pt-1 pb-1.5 text-[11px] font-medium text-muted-foreground">轉換為</p>
        <div className="grid grid-cols-3 gap-1">
          {blockTypes.map((type) => {
            const Icon = type.icon;
            return (
              <button
                key={type.label}
                type="button"
                onClick={run((target) => {
                  editor.commands.setTextSelection(
                    Math.min(target.pos + 1, editor.state.doc.content.size),
                  );
                  type.apply(editor);
                })}
                className="flex flex-col items-center gap-1 rounded-md py-2 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:py-2.5"
              >
                <Icon className="size-4" />
                {type.label}
              </button>
            );
          })}
        </div>
        <div className="my-1.5 h-px bg-border" />
        {index > 0 && (
          <MenuRow
            icon={ArrowUp}
            label="上移"
            onClick={run((target) => moveBlock(editor, target, -1))}
          />
        )}
        {index >= 0 && index < last && (
          <MenuRow
            icon={ArrowDown}
            label="下移"
            onClick={run((target) => moveBlock(editor, target, 1))}
          />
        )}
        <MenuRow
          icon={Copy}
          label="複製區塊"
          onClick={run((target) =>
            editor
              .chain()
              .insertContentAt(target.pos + target.node.nodeSize, target.node.toJSON())
              .focus()
              .run(),
          )}
        />
        <MenuRow
          icon={Trash2}
          label="刪除區塊"
          destructive
          onClick={run((target) =>
            editor
              .chain()
              .deleteRange({ from: target.pos, to: target.pos + target.node.nodeSize })
              .focus()
              .run(),
          )}
        />
      </PopoverContent>
    </Popover>
  );
}
