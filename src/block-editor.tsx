import {
  EditorContent,
  ReactNodeViewRenderer,
  useEditor,
  useEditorState,
  type Editor,
} from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { DragHandle } from "@tiptap/extension-drag-handle-react";
import { Placeholder } from "@tiptap/extensions";
import { TextSelection } from "@tiptap/pm/state";
import { offset } from "@floating-ui/dom";
import { attachBlockReorder } from "./editor-block-reorder";
import type { Node as PmNode } from "@tiptap/pm/model";
import {
  Bold,
  Check,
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
  ListTree,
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
import { createEditorExtensions, SavedCodeBlock, type HtmlBlockEdit } from "./tiptap-extensions";
import { prepareEditorHtml, sanitizeEditorHtml } from "./tiptap-html";
import { isAllowedContentHref } from "./content-links";
import { HtmlCodeEditor } from "./html-code-editor";
import { EditorToolbar } from "./editor-toolbar";
import { CodeBlockView } from "./editor-code-block";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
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
  active?: boolean;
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
const EditorCodeBlock = SavedCodeBlock.extend({
  addNodeView: () => ReactNodeViewRenderer(CodeBlockView),
});

// Must be a stable object: DragHandle re-creates its plugin (hiding the handle) whenever
// this config changes identity.
const handlePosition = {
  placement: "left-start" as const,
  strategy: "absolute" as const,
  middleware: [offset({ mainAxis: 4, crossAxis: 1 })],
};
const styleTypes = [...blockTypes.slice(0, 4), blockTypes[8]!];

export default function BlockEditor({
  value,
  onChange,
  disabled,
  onSourceModeChange,
  labelledBy = "content-body-label",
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
  const [dockTab, setDockTab] = useState<string | null>(null);
  const insertOpen = dockTab === "insert";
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
      }).map((extension) =>
        // Editor-only: code blocks get a language picker; saved HTML is unchanged.
        extension.name === "codeBlock" ? EditorCodeBlock : extension,
      ),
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
      attributes: { "aria-labelledby": labelledBy, class: "rich-text" },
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
  // Headings in document order, for the toolbar outline.
  const outline =
    useEditorState({
      editor,
      selector: ({ editor }) => {
        if (!editor) return [];
        const headings: { pos: number; level: number; text: string }[] = [];
        editor.state.doc.descendants((node, pos) => {
          if (node.type.name === "heading" && node.textContent.trim())
            headings.push({
              pos,
              level: Number(node.attrs.level) || 2,
              text: Array.from(node.textContent.trim()).slice(0, 80).join(""),
            });
          return node.type.name !== "heading";
        });
        return headings;
      },
      equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b),
    }) ?? [];
  const jumpToHeading = (pos: number) => {
    setDockTab(null);
    editor
      .chain()
      .focus()
      .setTextSelection(pos + 1)
      .run();
    const element = editor.view.nodeDOM(pos);
    if (element instanceof HTMLElement)
      element.scrollIntoView({
        block: "center",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      });
  };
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
  // Once the "/" is gone, a new one may open the menu again.
  if (!state?.slash && dismissedSlash) setDismissedSlash("");
  const [menuSession, setMenuSession] = useState("");
  const session = `${slashKey}|${dockTab}`;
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
  // Dismissal sticks to this "/" (its position) until it is deleted, as in Notion.
  const slashAnchor = state.slash ? String(state.slash.from) : "";
  const slashActive = Boolean(state.slash && state.focused && slashAnchor !== dismissedSlash);
  let showInsert = !disabled && !source && !link && !dockTab && slashActive;
  const range = state.slash ?? {
    from: editor.state.selection.from,
    to: editor.state.selection.from,
  };
  const finishInsert = () => {
    setDockTab(null);
    setDismissedSlash(slashAnchor);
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
    // Caret inside an existing link edits the whole link, like Notion.
    if (editor.state.selection.empty && editor.isActive("link"))
      editor.chain().extendMarkRange("link").run();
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
    editor?.view.dom.focus();
  }
  function applyLink(override?: string) {
    if (!editor || !link || disabled) return;
    const href = (override ?? link.href).trim();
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
  const shortcuts: Record<string, string> = {
    粗體: "⌘B",
    斜體: "⌘I",
    底線: "⌘U",
    刪除線: "⌘⇧S",
    行內程式碼: "⌘E",
  };
  const panelItems: Record<string, BlockAction[]> = {
    insert: visibleActions,
    style: styleTypes.map((type) => ({
      label: type.label,
      hint: type.label === currentType ? "目前樣式" : "",
      search: "",
      icon: type.icon,
      active: type.label === currentType,
      run: () => type.apply(editor),
    })),
    format: formats.map((item) => ({
      label: item.label,
      hint: shortcuts[item.label] ?? "",
      search: "",
      icon: item.icon,
      active: item.active,
      run: item.run,
    })),
    list: lists.map((item) => ({
      label: item.label,
      hint: item.active ? "點選以取消" : "",
      search: "",
      icon: item.icon,
      active: item.active,
      run: item.run,
    })),
  };
  const currentItems = dockTab ? (panelItems[dockTab] ?? []) : visibleActions;
  const runAction = (index: number) => {
    const action = currentItems[index];
    if (!action) return;
    action.run();
    finishInsert();
  };
  const panelFor = (id: string, ariaLabel: string) => (
    <InsertMenu
      menuId={menuId}
      ariaLabel={ariaLabel}
      title={ariaLabel}
      actions={panelItems[id] ?? []}
      activeIndex={activeIndex}
      onHover={setActiveIndex}
      reduced={Boolean(reducedMotion)}
      onRun={runAction}
      onCancel={() => {
        finishInsert();
        editor.commands.focus();
      }}
      empty={(panelItems[id] ?? []).length === 0}
      embedded
    />
  );

  // Slash menus float at the caret (flipping above it near the viewport bottom);
  // the dock's "插入" opens the same menu above the bottom toolbar.
  let menuStyle: CSSProperties | null = null;
  if (showInsert && state.slash) {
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
      ariaLabel="插入區塊"
      title="插入區塊 · ↑↓ 選擇，Enter 確認"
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
      style={menuStyle ?? { left: 8, bottom: 96 }}
      className="fixed"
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
          computePositionConfig={handlePosition}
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
        pluginKey="linkBubble"
        className="flex max-w-[min(22rem,calc(100vw-2rem))] items-center gap-1 rounded-lg border border-border bg-popover p-1 pl-2.5 text-[13px] shadow-float"
        options={{ placement: "bottom-start", offset: 6 }}
        shouldShow={({ editor }) =>
          !disabled &&
          !source &&
          !link &&
          !dockTab &&
          editor.isEditable &&
          editor.state.selection.empty &&
          editor.isActive("link")
        }
      >
        <Link2 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <a
          href={String(editor.getAttributes("link").href ?? "")}
          target="_blank"
          rel="noopener noreferrer"
          className="min-w-0 flex-1 truncate font-mono text-xs text-primary underline-offset-2 hover:underline"
        >
          {String(editor.getAttributes("link").href ?? "")}
        </a>
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={openLink}
          className="h-7 shrink-0 rounded-md px-2 text-xs hover:bg-muted"
        >
          編輯
        </button>
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => editor.chain().focus().extendMarkRange("link").unsetLink().run()}
          className="h-7 shrink-0 rounded-md px-2 text-xs text-destructive hover:bg-destructive/10"
        >
          移除
        </button>
      </BubbleMenu>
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
              className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto no-scrollbar overflow-y-hidden rounded-xl border border-border bg-popover p-1 text-[13px] shadow-float"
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
          <EditorToolbar
            label="編輯工具"
            openMenu={dockTab}
            onOpenMenu={setDockTab}
            items={[
              {
                id: "insert",
                label: "插入",
                icon: Plus,
                showLabel: true,
                menu: panelFor("insert", "插入區塊"),
              },
              {
                id: "style",
                label: currentType,
                icon:
                  state.heading === 2
                    ? Heading2
                    : state.heading === 3
                      ? Heading3
                      : state.heading === 4
                        ? Heading4
                        : Pilcrow,
                showLabel: true,
                menu: panelFor("style", "文字樣式"),
              },
              ...formats.map((item, index) => ({
                id: item.label,
                label: item.label,
                icon: item.icon,
                active: item.active,
                onSelect: item.run,
                divider: index === 0,
                desktopOnly: true,
              })),
              {
                id: "format",
                label: "格式",
                icon: Bold,
                active: formats.some((item) => item.active),
                menu: panelFor("format", "文字格式"),
                mobileOnly: true,
              },
              { id: "link", label: "連結", icon: Link2, active: state.link, onSelect: openLink },
              {
                id: "list",
                label: "清單與引用",
                icon: List,
                active: lists.some((item) => item.active),
                menu: panelFor("list", "清單與引用"),
                divider: true,
              },
              {
                id: "outline",
                label: "大綱",
                icon: ListTree,
                disabled: outline.length === 0,
                menu: (
                  <div className="grid max-h-[min(60vh,420px)] gap-0.5 overflow-y-auto p-1.5">
                    <p className="px-2.5 pt-1.5 pb-1 text-xs font-medium text-muted-foreground">
                      大綱 · {outline.length} 個標題
                    </p>
                    {outline.map((heading) => (
                      <button
                        key={heading.pos}
                        type="button"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => jumpToHeading(heading.pos)}
                        className={cn(
                          "flex min-h-9 items-center gap-2 rounded-lg px-2.5 text-left text-sm hover:bg-muted pointer-coarse:min-h-11",
                          heading.level >= 3 && "pl-6 text-muted-foreground",
                          heading.level >= 4 && "pl-9",
                        )}
                      >
                        <span className="w-5 shrink-0 font-mono text-[11px] text-muted-foreground">
                          H{heading.level}
                        </span>
                        <span className="truncate">{heading.text}</span>
                      </button>
                    ))}
                  </div>
                ),
                divider: true,
              },
              {
                id: "undo",
                label: "復原",
                icon: Undo2,
                disabled: !state.undo,
                onSelect: () => editor.chain().focus().undo().run(),
                divider: true,
              },
              {
                id: "redo",
                label: "重做",
                icon: Redo2,
                disabled: !state.redo,
                onSelect: () => editor.chain().focus().redo().run(),
                desktopOnly: true,
              },
            ]}
          />
        </div>
      )}
      {menu && createPortal(menu, document.body)}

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
                  <div
                    className="rich-text text-sm"
                    dangerouslySetInnerHTML={{ __html: safePreview }}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">輸入 HTML 後會在這裡顯示結果。</p>
                )}
              </div>
              {removedParts.length > 0 && (
                <div className="shrink-0 border-t border-border bg-warning-soft/60 px-4 py-3 text-xs text-warning">
                  <p className="mb-1.5 font-medium">以下內容不會保留：</p>
                  <div className="flex flex-wrap gap-1.5">
                    {removedParts.map((part) => (
                      <code
                        key={part}
                        className="rounded bg-card px-1.5 py-0.5 text-[11px] text-foreground"
                      >
                        {part}
                      </code>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
          {error && (
            <output
              role="alert"
              className="border-t border-border px-5 py-2.5 text-sm text-destructive"
            >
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

      {link &&
        createPortal(
          <LinkEditor
            editor={editor}
            draft={link}
            error={error}
            inputRef={linkInput}
            disabled={disabled}
            onChange={(href) => {
              setLink((current) => (current ? { ...current, href } : null));
              setError("");
            }}
            onApply={() => applyLink()}
            onRemove={() => applyLink("")}
            onClose={closeLink}
          />,
          document.body,
        )}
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

/** Notion-style inline link editor anchored under the selected text. */
function LinkEditor({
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
  ariaLabel,
  title,
  actions,
  activeIndex,
  onHover,
  reduced,
  onRun,
  onCancel,
  className,
  style,
  empty,
  embedded,
}: {
  menuId: string;
  ariaLabel: string;
  title: string;
  actions: BlockAction[];
  activeIndex: number;
  onHover: (index: number) => void;
  reduced: boolean;
  onRun: (index: number) => void;
  onCancel: () => void;
  className?: string;
  style?: CSSProperties;
  empty?: boolean;
  /** Rendered inside the editor dock's morphing panel instead of floating at the caret. */
  embedded?: boolean;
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
      aria-label={ariaLabel}
      data-insert-menu={menuId}
      initial={reduced || embedded ? false : { opacity: 0, y: 4, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
      style={style}
      className={cn(
        "overflow-y-auto p-1.5 text-popover-foreground",
        embedded
          ? "max-h-[min(20rem,50dvh)] w-full bg-transparent"
          : "z-50 max-h-80 w-72 rounded-xl border border-border bg-popover shadow-float",
        className,
      )}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onCancel();
        }
      }}
    >
      <p className="px-2 pt-1 pb-1.5 font-mono text-[10.5px] font-medium tracking-wider text-muted-foreground uppercase">
        {empty ? "沒有符合的區塊" : title}
      </p>
      {actions.map((action, index) => {
        const Icon = action.icon;
        return (
          <button
            key={action.label}
            type="button"
            role={action.active === undefined ? "menuitem" : "menuitemcheckbox"}
            aria-checked={action.active === undefined ? undefined : action.active}
            data-index={index}
            data-active={index === activeIndex ? "" : undefined}
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => onHover(index)}
            onClick={() => onRun(index)}
            className="group flex w-full items-center gap-3 rounded-[12px] px-2 py-1.5 text-left outline-none data-[active]:bg-muted"
          >
            <span
              className={cn(
                "grid size-8 shrink-0 place-items-center rounded-[10px] border border-border",
                action.active
                  ? "bg-accent text-accent-foreground"
                  : "bg-card text-muted-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium">{action.label}</span>
              {action.hint && !embedded && (
                <span className="block truncate text-xs text-muted-foreground">{action.hint}</span>
              )}
            </span>
            {embedded && action.hint && (
              <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                {action.hint}
              </span>
            )}
            {action.active && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
          </button>
        );
      })}
      <button
        type="button"
        role="menuitem"
        data-cancel=""
        onMouseDown={(event) => event.preventDefault()}
        onClick={onCancel}
        className={cn(
          "mt-1 w-full rounded-[12px] px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-muted",
          embedded && "sr-only",
        )}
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
