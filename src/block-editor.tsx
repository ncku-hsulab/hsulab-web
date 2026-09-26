import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { DragHandle } from "@tiptap/extension-drag-handle-react";
import { Placeholder } from "@tiptap/extensions";
import { TextSelection } from "@tiptap/pm/state";
import { offset } from "@floating-ui/dom";
import { attachBlockReorder } from "./editor-block-reorder";
import type { Node as PmNode } from "@tiptap/pm/model";
import {
  Bold,
  ChevronDown,
  Code,
  Copy,
  FileCode2,
  GripVertical,
  Heading2,
  Heading3,
  Heading4,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Pilcrow,
  Plus,
  Quote,
  Redo2,
  SquareCode,
  Strikethrough,
  Table,
  Trash2,
  Underline,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { ContentEditorProps } from "./content-editor";
import { createEditorExtensions, type HtmlBlockEdit } from "./tiptap-extensions";
import { prepareEditorHtml, sanitizeEditorHtml } from "./tiptap-html";
import { isAllowedContentHref } from "./content-links";
import { HtmlCodeEditor } from "./html-code-editor";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Source = { html: string; from: number; to: number; editing: boolean };
type LinkDraft = { href: string; from: number; to: number };
type BlockAction = {
  label: string;
  hint: string;
  search: string;
  icon: LucideIcon;
  run: () => void;
};
type HoveredBlock = { node: PmNode; pos: number } | null;

const blockTypes: { label: string; icon: LucideIcon; apply: (editor: Editor) => void }[] = [
  { label: "內文", icon: Pilcrow, apply: (editor) => editor.chain().focus().setParagraph().run() },
  {
    label: "標題 2",
    icon: Heading2,
    apply: (editor) => editor.chain().focus().setHeading({ level: 2 }).run(),
  },
  {
    label: "標題 3",
    icon: Heading3,
    apply: (editor) => editor.chain().focus().setHeading({ level: 3 }).run(),
  },
  {
    label: "標題 4",
    icon: Heading4,
    apply: (editor) => editor.chain().focus().setHeading({ level: 4 }).run(),
  },
  {
    label: "項目清單",
    icon: List,
    apply: (editor) => editor.chain().focus().toggleBulletList().run(),
  },
  {
    label: "編號清單",
    icon: ListOrdered,
    apply: (editor) => editor.chain().focus().toggleOrderedList().run(),
  },
  {
    label: "待辦清單",
    icon: ListChecks,
    apply: (editor) => editor.chain().focus().toggleTaskList().run(),
  },
  {
    label: "引用",
    icon: Quote,
    apply: (editor) => editor.chain().focus().toggleBlockquote().run(),
  },
  {
    label: "程式碼",
    icon: SquareCode,
    apply: (editor) => editor.chain().focus().toggleCodeBlock().run(),
  },
];
const styleTypes = [...blockTypes.slice(0, 4), blockTypes[8]!];

export default function BlockEditor({
  value,
  onChange,
  disabled,
  onSourceModeChange,
}: ContentEditorProps) {
  const [initial] = useState(() => {
    try {
      return { html: prepareEditorHtml(value), error: "" };
    } catch {
      return { html: "", error: "無法開啟既有內容，原文已保留。請先複製保存。" };
    }
  });
  const [source, setSource] = useState<Source | null>(null);
  const [link, setLink] = useState<LinkDraft | null>(null);
  const [error, setError] = useState("");
  const [insertOpen, setInsertOpen] = useState(false);
  const [dismissedSlash, setDismissedSlash] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [hovered, setHovered] = useState<HoveredBlock>(null);
  const [blockMenu, setBlockMenu] = useState<HoveredBlock>(null);
  const [sourcePane, setSourcePane] = useState<"code" | "preview">("code");
  const linkInput = useRef<HTMLInputElement>(null);
  const menuId = useId();
  const reducedMotion = useReducedMotion();
  const editor = useEditor({
    extensions: [
      ...createEditorExtensions(({ position, html }: HtmlBlockEdit) => {
        setSource({ html, from: position, to: position + 1, editing: true });
        onSourceModeChange(true);
      }),
      Placeholder.configure({
        showOnlyCurrent: true,
        placeholder: ({ node }) =>
          node.type.name === "heading" ? "標題" : "輸入內容，或按「/」插入區塊",
      }),
    ],
    content: initial.html,
    // ContentEditor mounts this component only inside ClientOnly. Seed useEditorState
    // with the live editor; a null initial snapshot otherwise waits for a transaction.
    immediatelyRender: true,
    editable: !disabled && !initial.error,
    editorProps: {
      attributes: { "aria-labelledby": "content-body-label", class: "rich-text" },
      transformPastedHTML: prepareEditorHtml,
      // While the slash menu is open, the caret stays in the editor (Notion-style):
      // arrows move the highlight, Enter inserts, Escape dismisses.
      handleKeyDown: (_view, event) => {
        // The handler is created once, so it reads the rendered menu instead of React state.
        const menu = document.querySelector<HTMLElement>(`[data-insert-menu="${menuId}"]`);
        if (!menu) return false;
        const count = menu.querySelectorAll("[data-index]").length;
        if ((event.key === "ArrowDown" || event.key === "ArrowUp") && count) {
          const step = event.key === "ArrowDown" ? 1 : -1;
          setActiveIndex((index) => (index + step + count) % count);
          return true;
        }
        if ((event.key === "Enter" || event.key === "Tab") && count) {
          menu.querySelector<HTMLElement>("[data-active]")?.click();
          return true;
        }
        if (event.key === "Escape") {
          menu.querySelector<HTMLElement>("[data-cancel]")?.click();
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor }) => {
      if (editor.isEditable && !initial.error) onChange(editor.getHTML());
    },
  });
  const state = useEditorState({
    editor,
    selector: ({ editor }) => {
      if (!editor) return null;
      const { selection } = editor.state;
      const before = selection.$from.parent.textBetween(0, selection.$from.parentOffset);
      const slash =
        selection.empty &&
        selection.$from.parent.type.name === "paragraph" &&
        /^\/[^\s/]*$/.test(before)
          ? { from: selection.$from.start(), to: selection.from, query: before.slice(1) }
          : null;
      return {
        slash,
        focused: editor.isFocused,
        bold: editor.isActive("bold"),
        italic: editor.isActive("italic"),
        underline: editor.isActive("underline"),
        strike: editor.isActive("strike"),
        code: editor.isActive("code"),
        link: editor.isActive("link"),
        bullet: editor.isActive("bulletList"),
        ordered: editor.isActive("orderedList"),
        task: editor.isActive("taskList"),
        quote: editor.isActive("blockquote"),
        codeBlock: editor.isActive("codeBlock"),
        heading: [2, 3, 4].find((level) => editor.isActive("heading", { level })),
        table: editor.isActive("table"),
        undo: editor.can().undo(),
        redo: editor.can().redo(),
      };
    },
  });
  useEffect(() => {
    editor?.setEditable(!disabled && !source && !link && !initial.error, false);
  }, [editor, disabled, source, link, initial.error]);
  useEffect(() => {
    if (initial.error) onSourceModeChange(true);
  }, [initial.error, onSourceModeChange]);
  const reorder = useRef<ReturnType<typeof attachBlockReorder> | null>(null);
  useEffect(() => {
    if (!editor || disabled) return;
    const attached = attachBlockReorder(editor);
    reorder.current = attached;
    return () => {
      attached.destroy();
      reorder.current = null;
    };
  }, [editor, disabled]);

  const slashKey = state?.slash ? `${state.slash.from}:${state.slash.to}:${state.slash.query}` : "";
  const [menuSession, setMenuSession] = useState("");
  const session = `${slashKey}|${insertOpen}`;
  // Reset the highlight when the query or the way the menu was opened changes.
  if (session !== menuSession) {
    setMenuSession(session);
    setActiveIndex(0);
  }

  if (initial.error)
    return (
      <section className="grid gap-3">
        <p
          role="alert"
          className="rounded-lg bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
        >
          {initial.error}
        </p>
        <Textarea
          aria-label="保留的原始內容"
          readOnly
          value={value}
          rows={14}
          className="font-mono text-xs"
        />
      </section>
    );
  if (!editor || !state) return <EditorSkeleton />;

  // A typed "/" opens the menu only while the editor has focus (clicking away closes it).
  const slashActive = Boolean(state.slash && state.focused && slashKey !== dismissedSlash);
  let showInsert = !disabled && !source && !link && (insertOpen || slashActive);
  const range = state.slash ?? {
    from: editor.state.selection.from,
    to: editor.state.selection.from,
  };
  const finishInsert = () => {
    setInsertOpen(false);
    setDismissedSlash(slashKey);
  };
  function openHtml() {
    setSource({ html: "", from: range.from, to: range.to, editing: false });
    onSourceModeChange(true);
    finishInsert();
  }
  function closeSource() {
    setSource(null);
    setError("");
    onSourceModeChange(false);
    editor?.setEditable(!disabled, false);
  }
  function applyHtml() {
    if (!source || !editor || disabled) return;
    try {
      const html = sanitizeEditorHtml(source.html);
      const probe = document.createElement("div");
      probe.innerHTML = html;
      if (!probe.textContent?.trim()) throw new Error("請輸入含文字內容的安全 HTML。");
      // Source mode pauses native edits and autosave, so this range remains stable.
      editor.setEditable(true, false);
      const inserted = editor.commands.insertContentAt(
        { from: source.from, to: source.to },
        { type: "htmlBlock", attrs: { html } },
      );
      if (!inserted) {
        editor.setEditable(false, false);
        throw new Error("無法插入這個區塊。");
      }
      closeSource();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "無法套用 HTML。");
    }
  }
  function openLink() {
    if (!editor || disabled) return;
    setLink({
      href: String(editor.getAttributes("link").href ?? ""),
      from: editor.state.selection.from,
      to: editor.state.selection.to,
    });
    setError("");
    onSourceModeChange(true);
    finishInsert();
  }
  function closeLink() {
    setLink(null);
    setError("");
    onSourceModeChange(false);
    editor?.setEditable(!disabled, false);
  }
  function applyLink() {
    if (!editor || !link || disabled) return;
    const href = link.href.trim();
    if (href && !isAllowedContentHref(href)) {
      setError("請使用安全的網站、站內、郵件或電話連結。");
      return;
    }
    editor.setEditable(true, false);
    const chain = editor
      .chain()
      .setTextSelection({ from: link.from, to: link.to })
      .extendMarkRange("link");
    if (href) chain.setLink({ href }).run();
    else chain.unsetLink().run();
    closeLink();
  }
  /** Notion-style "+": open an empty line under the hovered block and start a slash query. */
  function addBelow(block: HoveredBlock) {
    if (!editor || !block) return;
    const at = block.pos + block.node.nodeSize;
    editor
      .chain()
      .insertContentAt(at, { type: "paragraph", content: [{ type: "text", text: "/" }] })
      .setTextSelection(at + 2)
      .focus()
      .run();
    setDismissedSlash("");
  }
  function convertBlock(block: HoveredBlock, apply: (editor: Editor) => void) {
    if (!editor || !block) return;
    editor.commands.setTextSelection(Math.min(block.pos + 1, editor.state.doc.content.size));
    apply(editor);
  }
  function duplicateBlock(block: HoveredBlock) {
    if (!editor || !block) return;
    editor
      .chain()
      .insertContentAt(block.pos + block.node.nodeSize, block.node.toJSON())
      .focus()
      .run();
  }
  function deleteBlock(block: HoveredBlock) {
    if (!editor || !block) return;
    editor
      .chain()
      .deleteRange({ from: block.pos, to: block.pos + block.node.nodeSize })
      .focus()
      .run();
  }

  const blockActions: BlockAction[] = [
    {
      label: "內文",
      hint: "一般段落文字",
      search: "paragraph text 段落",
      icon: Pilcrow,
      run: () => editor.chain().focus().deleteRange(range).setParagraph().run(),
    },
    ...(
      [
        [2, Heading2, "大段落標題"],
        [3, Heading3, "小節標題"],
        [4, Heading4, "細項標題"],
      ] as const
    ).map(([level, icon, hint]) => ({
      label: `標題 ${level}`,
      hint,
      search: `heading h${level}`,
      icon,
      run: () => editor.chain().focus().deleteRange(range).setHeading({ level }).run(),
    })),
    {
      label: "項目清單",
      hint: "無序的重點",
      search: "bullet list ul",
      icon: List,
      run: () => editor.chain().focus().deleteRange(range).toggleBulletList().run(),
    },
    {
      label: "編號清單",
      hint: "有順序的步驟",
      search: "ordered list ol number",
      icon: ListOrdered,
      run: () => editor.chain().focus().deleteRange(range).toggleOrderedList().run(),
    },
    {
      label: "待辦清單",
      hint: "可勾選的項目",
      search: "task checklist todo",
      icon: ListChecks,
      run: () => editor.chain().focus().deleteRange(range).toggleTaskList().run(),
    },
    {
      label: "引用",
      hint: "引述或重點段落",
      search: "quote blockquote",
      icon: Quote,
      run: () => editor.chain().focus().deleteRange(range).toggleBlockquote().run(),
    },
    {
      label: "程式碼",
      hint: "程式碼區塊",
      search: "code pre",
      icon: SquareCode,
      run: () => editor.chain().focus().deleteRange(range).toggleCodeBlock().run(),
    },
    {
      label: "分隔線",
      hint: "段落之間的分隔",
      search: "divider rule hr line",
      icon: Minus,
      run: () => editor.chain().focus().deleteRange(range).setHorizontalRule().run(),
    },
    {
      label: "表格",
      hint: "3 × 3 含標題列",
      search: "table grid",
      icon: Table,
      run: () =>
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
          .run(),
    },
    {
      label: "HTML 區塊",
      hint: "安全清理後的自訂 HTML",
      search: "html custom embed",
      icon: FileCode2,
      run: openHtml,
    },
  ];
  const visibleActions = blockActions.filter(
    (action) =>
      insertOpen ||
      !state.slash?.query ||
      `${action.label} ${action.search}`.toLowerCase().includes(state.slash.query.toLowerCase()),
  );
  // Like Notion, a query that matches nothing for a few characters closes the menu.
  if (!insertOpen && visibleActions.length === 0 && (state.slash?.query.length ?? 0) >= 3)
    showInsert = false;
  const runAction = (index: number) => {
    const action = visibleActions[index];
    if (!action) return;
    action.run();
    finishInsert();
  };

  const formats = [
    {
      label: "粗體",
      icon: Bold,
      active: state.bold,
      run: () => editor.chain().focus().toggleBold().run(),
    },
    {
      label: "斜體",
      icon: Italic,
      active: state.italic,
      run: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      label: "底線",
      icon: Underline,
      active: state.underline,
      run: () => editor.chain().focus().toggleUnderline().run(),
    },
    {
      label: "刪除線",
      icon: Strikethrough,
      active: state.strike,
      run: () => editor.chain().focus().toggleStrike().run(),
    },
    {
      label: "行內程式碼",
      icon: Code,
      active: state.code,
      run: () => editor.chain().focus().toggleCode().run(),
    },
  ];
  const lists = [
    {
      label: "項目清單",
      icon: List,
      active: state.bullet,
      run: () => editor.chain().focus().toggleBulletList().run(),
    },
    {
      label: "編號清單",
      icon: ListOrdered,
      active: state.ordered,
      run: () => editor.chain().focus().toggleOrderedList().run(),
    },
    {
      label: "待辦清單",
      icon: ListChecks,
      active: state.task,
      run: () => editor.chain().focus().toggleTaskList().run(),
    },
    {
      label: "引用",
      icon: Quote,
      active: state.quote,
      run: () => editor.chain().focus().toggleBlockquote().run(),
    },
  ];
  const currentType = state.heading ? `標題 ${state.heading}` : state.codeBlock ? "程式碼" : "內文";

  // Slash menus float at the caret (flipping above it near the viewport bottom);
  // the dock's "插入" opens the same menu above the bottom toolbar.
  let menuStyle: CSSProperties | null = null;
  if (showInsert && slashActive && !insertOpen && state.slash) {
    try {
      const caret = editor.view.coordsAtPos(state.slash.to);
      const below = window.innerHeight - caret.bottom > 340;
      menuStyle = {
        left: Math.max(8, Math.min(caret.left, window.innerWidth - 296)),
        ...(below ? { top: caret.bottom + 8 } : { bottom: window.innerHeight - caret.top + 8 }),
      };
    } catch {
      menuStyle = null;
    }
  }

  let safePreview = "";
  let removedParts: string[] = [];
  if (source) {
    try {
      safePreview = sanitizeEditorHtml(source.html);
      removedParts = removedMarkup(source.html, safePreview);
    } catch {
      /* Apply reports size errors without rendering unsafe HTML. */
    }
  }
  const restoreFocus = (event: Event) => {
    event.preventDefault();
    editor.view.dom.focus();
  };
  const menu = showInsert ? (
    <InsertMenu
      menuId={menuId}
      actions={visibleActions}
      activeIndex={activeIndex}
      onHover={setActiveIndex}
      reduced={Boolean(reducedMotion)}
      onRun={runAction}
      onCancel={() => {
        finishInsert();
        editor.commands.focus();
      }}
      empty={visibleActions.length === 0}
      style={menuStyle ?? undefined}
      className={menuStyle ? "fixed" : "absolute bottom-full left-0 mb-2"}
    />
  ) : null;

  return (
    <div
      className="relative flex min-h-(--editor-min-height,14rem) min-w-0 flex-col"
      data-readonly={disabled ? "true" : undefined}
    >
      {error && !source && !link && (
        <output
          role="alert"
          className="mb-3 rounded-lg bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
        >
          {error}
        </output>
      )}
      {!disabled && (
        <DragHandle
          editor={editor}
          onNodeChange={({ node, pos }) => setHovered(node ? { node, pos } : null)}
          onElementDragStart={() => reorder.current?.start()}
          computePositionConfig={{
            placement: "left-start",
            strategy: "absolute",
            middleware: [offset({ mainAxis: 10, crossAxis: 1 })],
          }}
          className="pointer-coarse:hidden"
        >
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              aria-label="在下方新增區塊"
              title="在下方新增區塊"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => addBelow(hovered)}
              className="grid size-6 place-items-center rounded text-muted-foreground/70 transition-colors hover:bg-muted hover:text-foreground"
            >
              <Plus className="size-4" />
            </button>
            <Popover open={Boolean(blockMenu)} onOpenChange={(open) => !open && setBlockMenu(null)}>
              <PopoverAnchor asChild>
                <button
                  type="button"
                  aria-label="拖曳移動，或點選開啟區塊選單"
                  title="拖曳移動 · 點選開啟選單"
                  onClick={() => setBlockMenu(hovered)}
                  className="grid h-6 w-5 cursor-grab place-items-center rounded text-muted-foreground/70 transition-colors hover:bg-muted hover:text-foreground active:cursor-grabbing"
                >
                  <GripVertical className="size-4" />
                </button>
              </PopoverAnchor>
              <PopoverContent
                side="left"
                align="start"
                className="w-56 p-1.5"
                onCloseAutoFocus={(event) => event.preventDefault()}
              >
                <p className="px-2 pt-1 pb-1.5 text-[11px] font-medium text-muted-foreground">
                  轉換為
                </p>
                <div className="grid grid-cols-3 gap-1">
                  {blockTypes.map((type) => {
                    const Icon = type.icon;
                    return (
                      <button
                        key={type.label}
                        type="button"
                        onClick={() => {
                          convertBlock(blockMenu, type.apply);
                          setBlockMenu(null);
                        }}
                        className="flex flex-col items-center gap-1 rounded-md py-2 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <Icon className="size-4" />
                        {type.label}
                      </button>
                    );
                  })}
                </div>
                <div className="my-1.5 h-px bg-border" />
                <MenuRow
                  icon={Copy}
                  label="複製區塊"
                  onClick={() => {
                    duplicateBlock(blockMenu);
                    setBlockMenu(null);
                  }}
                />
                <MenuRow
                  icon={Trash2}
                  label="刪除區塊"
                  destructive
                  onClick={() => {
                    deleteBlock(blockMenu);
                    setBlockMenu(null);
                  }}
                />
              </PopoverContent>
            </Popover>
          </div>
        </DragHandle>
      )}
      <EditorContent editor={editor} className="min-w-0 pb-4" />
      <BubbleMenu
        editor={editor}
        className="flex items-center gap-0.5 rounded-lg border border-border bg-popover p-1 shadow-float"
        options={{ placement: "top", offset: 8 }}
        shouldShow={({ editor, from, to }) =>
          !disabled &&
          !source &&
          !link &&
          editor.isEditable &&
          editor.state.selection instanceof TextSelection &&
          from !== to &&
          Boolean(editor.state.doc.textBetween(from, to).trim())
        }
      >
        {formats.map((item) => (
          <ToolButton key={item.label} {...item} />
        ))}
        <ToolButton label="連結" icon={Link2} active={state.link} run={openLink} />
      </BubbleMenu>

      {!disabled && (
        <div className="pointer-events-none sticky bottom-(--editor-dock-offset,1rem) z-20 mt-auto grid grid-cols-[minmax(0,1fr)] pt-6 justify-items-center gap-2">
          {state.table && (
            <div
              className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-border bg-popover p-1 text-[13px] shadow-float"
              role="toolbar"
              aria-label="表格工具"
            >
              <span className="px-2 text-xs text-muted-foreground">表格</span>
              {[
                { label: "新增列", run: () => editor.chain().focus().addRowAfter().run() },
                { label: "新增欄", run: () => editor.chain().focus().addColumnAfter().run() },
                { label: "刪除列", run: () => editor.chain().focus().deleteRow().run() },
                { label: "刪除欄", run: () => editor.chain().focus().deleteColumn().run() },
                { label: "刪除表格", run: () => editor.chain().focus().deleteTable().run() },
              ].map(({ label, run }) => (
                <button
                  key={label}
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={run}
                  className={cn(
                    "h-8 shrink-0 rounded-md px-2.5 hover:bg-muted",
                    label === "刪除表格" && "text-destructive hover:bg-destructive/10",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <div className="pointer-events-auto relative max-w-full">
            {!menuStyle && menu}
            <div
              className="flex max-w-full items-center gap-0.5 overflow-x-auto rounded-2xl border border-border bg-popover/95 p-1.5 shadow-float backdrop-blur [scrollbar-width:none]"
              role="toolbar"
              aria-label="編輯工具"
            >
              <button
                type="button"
                aria-expanded={showInsert}
                aria-haspopup="menu"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setInsertOpen(!insertOpen)}
                className="flex h-9 shrink-0 items-center gap-1 rounded-xl bg-primary px-3 text-[13px] font-medium text-primary-foreground transition-colors hover:bg-primary/90 pointer-coarse:h-10"
              >
                <Plus className="size-4" />
                插入
              </button>
              <ToolbarDivider />
              <DropdownMenu>
                <DropdownMenuTrigger
                  onMouseDown={(event) => event.preventDefault()}
                  className="flex h-9 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[13px] text-foreground/80 hover:bg-muted data-[state=open]:bg-muted pointer-coarse:h-10"
                  aria-label={`段落樣式：${currentType}`}
                >
                  {currentType}
                  <ChevronDown className="size-3.5 opacity-60" />
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  side="top"
                  align="start"
                  sideOffset={10}
                  className="w-40"
                  onCloseAutoFocus={(event) => event.preventDefault()}
                >
                  {styleTypes.map((type) => {
                    const Icon = type.icon;
                    return (
                      <DropdownMenuItem key={type.label} onSelect={() => type.apply(editor)}>
                        <Icon />
                        {type.label}
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
              <ToolbarDivider />
              {formats.map((item) => (
                <ToolButton key={item.label} {...item} />
              ))}
              <ToolButton label="連結" icon={Link2} active={state.link} run={openLink} />
              <ToolbarDivider />
              {lists.map((item) => (
                <ToolButton key={item.label} {...item} />
              ))}
              <ToolbarDivider />
              <ToolButton
                label="復原"
                icon={Undo2}
                disabled={!state.undo}
                run={() => editor.chain().focus().undo().run()}
              />
              <ToolButton
                label="重做"
                icon={Redo2}
                disabled={!state.redo}
                run={() => editor.chain().focus().redo().run()}
              />
            </div>
          </div>
        </div>
      )}
      {menuStyle && menu && createPortal(menu, document.body)}

      <Dialog open={Boolean(source)} onOpenChange={(open) => !open && closeSource()}>
        <DialogContent
          className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl"
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={restoreFocus}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <DialogHeader className="border-b border-border px-5 py-4 text-left">
            <DialogTitle>{source?.editing ? "編輯 HTML 區塊" : "插入 HTML 區塊"}</DialogTitle>
            <DialogDescription>
              只套用到這個區塊；腳本、事件屬性、嵌入、表單與不安全樣式會被移除，右側即為實際會顯示的結果。
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-1 border-b border-border px-5 py-2 md:hidden" role="tablist">
            {(["code", "preview"] as const).map((pane) => (
              <button
                key={pane}
                type="button"
                role="tab"
                aria-selected={sourcePane === pane}
                onClick={() => setSourcePane(pane)}
                className="h-9 rounded-md px-3 text-sm text-muted-foreground aria-selected:bg-muted aria-selected:font-medium aria-selected:text-foreground"
              >
                {pane === "code" ? "原始碼" : "預覽"}
              </button>
            ))}
          </div>
          <div className="grid min-h-0 flex-1 md:grid-cols-2">
            <section
              className={cn(
                "flex min-h-[18rem] flex-col bg-[#1e1e1e] md:min-h-[26rem]",
                sourcePane !== "code" && "max-md:hidden",
              )}
              aria-label="HTML 原始碼"
            >
              <div className="flex h-9 shrink-0 items-center gap-2 border-b border-black/40 bg-[#252526] px-3 text-[12px] text-[#cccccc]">
                <span className="flex h-full items-center gap-2 border-t-2 border-[#d1fa55] bg-[#1e1e1e] px-3">
                  <FileCode2 className="size-3.5 text-[#e37933]" />
                  block.html
                </span>
                <span className="ml-auto hidden text-[11px] text-[#8b8b8b] sm:inline">
                  HTML · UTF-8
                </span>
              </div>
              <div className="min-h-0 flex-1">
                {source && (
                  <HtmlCodeEditor
                    key={`${source.from}:${source.editing}`}
                    value={source.html}
                    label="HTML 原始碼"
                    focusOnMount
                    onChange={(html) =>
                      setSource((current) => (current ? { ...current, html } : null))
                    }
                    onSubmit={applyHtml}
                  />
                )}
              </div>
            </section>
            <section
              className={cn(
                "flex min-h-[18rem] flex-col bg-card md:min-h-[26rem] md:border-l md:border-border",
                sourcePane !== "preview" && "max-md:hidden",
              )}
              aria-label="安全 HTML 預覽"
            >
              <div className="flex h-9 shrink-0 items-center justify-between border-b border-border px-4 text-xs text-muted-foreground">
                <span>安全預覽</span>
                <span>清理後實際呈現</span>
              </div>
              <div className="min-h-0 flex-1 overflow-auto p-5">
                {safePreview ? (
                  <div className="rich-text text-sm" dangerouslySetInnerHTML={{ __html: safePreview }} />
                ) : (
                  <p className="text-sm text-muted-foreground">輸入 HTML 後會在這裡顯示結果。</p>
                )}
              </div>
              {removedParts.length > 0 && (
                <div className="shrink-0 border-t border-border bg-warning-soft/60 px-4 py-3 text-xs text-warning">
                  <p className="mb-1.5 font-medium">以下內容不會保留：</p>
                  <div className="flex flex-wrap gap-1.5">
                    {removedParts.map((part) => (
                      <code key={part} className="rounded bg-card px-1.5 py-0.5 text-[11px] text-foreground">
                        {part}
                      </code>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
          {error && (
            <output role="alert" className="border-t border-border px-5 py-2.5 text-sm text-destructive">
              {error}
            </output>
          )}
          <DialogFooter className="items-center border-t border-border px-5 py-3 sm:justify-between">
            <p className="hidden text-xs text-muted-foreground sm:block">
              <kbd className="rounded border border-border px-1 font-mono">⌘/Ctrl</kbd>
              {" + "}
              <kbd className="rounded border border-border px-1 font-mono">Enter</kbd> 套用 ·{" "}
              <kbd className="rounded border border-border px-1 font-mono">Esc</kbd> 取消
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={closeSource}>
                取消
              </Button>
              <Button type="button" disabled={disabled} onClick={applyHtml}>
                套用區塊
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(link)} onOpenChange={(open) => !open && closeLink()}>
        <DialogContent
          className="sm:max-w-md"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            linkInput.current?.focus();
          }}
          onCloseAutoFocus={restoreFocus}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle>編輯連結</DialogTitle>
            <DialogDescription>
              輸入網站、站內、郵件或電話連結；清空網址可移除連結。
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="editor-link-url">連結網址</Label>
            <Input
              ref={linkInput}
              id="editor-link-url"
              type="text"
              inputMode="url"
              autoComplete="off"
              placeholder="https:// 或 /publications"
              value={link?.href ?? ""}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "editor-link-error" : undefined}
              onChange={(event) => {
                setLink((current) => (current ? { ...current, href: event.target.value } : null));
                setError("");
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  applyLink();
                }
              }}
            />
            {error && (
              <output id="editor-link-error" role="alert" className="text-sm text-destructive">
                {error}
              </output>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={closeLink}>
              取消
            </Button>
            <Button type="button" disabled={disabled} onClick={applyLink}>
              套用連結
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Tag and attribute names present in the source but dropped by the sanitizer. */
function removedMarkup(original: string, cleaned: string): string[] {
  const names = (markup: string) => {
    const doc = new DOMParser().parseFromString(`<body>${markup}</body>`, "text/html");
    const found = new Set<string>();
    for (const element of doc.body.querySelectorAll("*")) {
      found.add(`<${element.tagName.toLowerCase()}>`);
      for (const attribute of element.attributes) found.add(attribute.name.toLowerCase());
    }
    return found;
  };
  const kept = names(cleaned);
  return [...names(original)].filter((name) => !kept.has(name)).slice(0, 12);
}

function ToolbarDivider() {
  return <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden />;
}

function ToolButton({
  label,
  icon: Icon,
  active,
  disabled,
  run,
}: {
  label: string;
  icon: LucideIcon;
  active?: boolean;
  disabled?: boolean;
  run: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={run}
      className="grid size-9 shrink-0 place-items-center rounded-lg text-foreground/70 transition-colors hover:bg-muted hover:text-foreground disabled:opacity-35 aria-pressed:bg-accent aria-pressed:text-accent-foreground pointer-coarse:size-10"
    >
      <Icon className="size-4" aria-hidden />
      <span className="sr-only">{label}</span>
    </button>
  );
}

function MenuRow({
  icon: Icon,
  label,
  onClick,
  destructive,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  destructive?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-muted",
        destructive && "text-destructive hover:bg-destructive/10",
      )}
    >
      <Icon className="size-4" />
      {label}
    </button>
  );
}

function InsertMenu({
  menuId,
  actions,
  activeIndex,
  onHover,
  reduced,
  onRun,
  onCancel,
  className,
  style,
  empty,
}: {
  menuId: string;
  actions: BlockAction[];
  activeIndex: number;
  onHover: (index: number) => void;
  reduced: boolean;
  onRun: (index: number) => void;
  onCancel: () => void;
  className?: string;
  style?: CSSProperties;
  empty?: boolean;
}) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current
      ?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex]);
  return (
    <motion.div
      ref={list}
      role="menu"
      tabIndex={-1}
      aria-label="插入區塊"
      data-insert-menu={menuId}
      initial={reduced ? false : { opacity: 0, y: 4, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
      style={style}
      className={cn(
        "z-50 max-h-80 w-72 overflow-y-auto rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-float",
        className,
      )}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onCancel();
        }
      }}
    >
      <p className="px-2 pt-1 pb-1.5 text-[11px] font-medium text-muted-foreground">
        {empty ? "沒有符合的區塊" : "插入區塊 · ↑↓ 選擇，Enter 確認"}
      </p>
      {actions.map((action, index) => {
        const Icon = action.icon;
        return (
          <button
            key={action.label}
            type="button"
            role="menuitem"
            data-index={index}
            data-active={index === activeIndex ? "" : undefined}
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => onHover(index)}
            onClick={() => onRun(index)}
            className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left outline-none data-[active]:bg-muted"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-md border border-border bg-card">
              <Icon className="size-4 text-muted-foreground" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-medium">{action.label}</span>
              <span className="block truncate text-xs text-muted-foreground">{action.hint}</span>
            </span>
          </button>
        );
      })}
      <button
        type="button"
        role="menuitem"
        data-cancel=""
        onMouseDown={(event) => event.preventDefault()}
        onClick={onCancel}
        className="mt-1 w-full rounded-lg px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-muted"
      >
        取消
      </button>
    </motion.div>
  );
}

function EditorSkeleton(): ReactNode {
  return (
    <output className="grid gap-3" aria-label="編輯器載入中">
      <span className="h-4 w-3/4 rounded bg-muted" />
      <span className="h-4 w-2/3 rounded bg-muted" />
      <span className="h-4 w-1/2 rounded bg-muted" />
      <span className="sr-only">編輯器載入中…</span>
    </output>
  );
}
