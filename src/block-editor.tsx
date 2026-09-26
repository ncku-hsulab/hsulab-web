import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import {
  Bold,
  Code,
  FileCode2,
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
  Underline,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ContentEditorProps } from "./content-editor";
import { createEditorExtensions, type HtmlBlockEdit } from "./tiptap-extensions";
import { prepareEditorHtml, sanitizeEditorHtml } from "./tiptap-html";
import { isAllowedContentHref } from "./content-links";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
  const sourceInput = useRef<HTMLTextAreaElement>(null);
  const linkInput = useRef<HTMLInputElement>(null);
  const reducedMotion = useReducedMotion();
  const menu = useRef<HTMLDivElement>(null);
  const editor = useEditor({
    extensions: createEditorExtensions(({ position, html }: HtmlBlockEdit) => {
      setSource({ html, from: position, to: position + 1, editing: true });
      onSourceModeChange(true);
    }),
    content: initial.html,
    // ContentEditor mounts this component only inside ClientOnly. Seed useEditorState
    // with the live editor; a null initial snapshot otherwise waits for a transaction.
    immediatelyRender: true,
    editable: !disabled && !initial.error,
    editorProps: {
      attributes: { "aria-labelledby": "content-body-label", class: "rich-text" },
      transformPastedHTML: prepareEditorHtml,
      handleKeyDown: (_view, event) => {
        if (event.key === "ArrowDown" && menu.current) {
          menu.current.querySelector<HTMLButtonElement>("button")?.focus();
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
        bold: editor.isActive("bold"),
        italic: editor.isActive("italic"),
        underline: editor.isActive("underline"),
        strike: editor.isActive("strike"),
        code: editor.isActive("code"),
        link: editor.isActive("link"),
        h2: editor.isActive("heading", { level: 2 }),
        h3: editor.isActive("heading", { level: 3 }),
        bullet: editor.isActive("bulletList"),
        ordered: editor.isActive("orderedList"),
        quote: editor.isActive("blockquote"),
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

  const slashKey = state.slash ? `${state.slash.from}:${state.slash.to}:${state.slash.query}` : "";
  const slashActive = Boolean(state.slash && slashKey !== dismissedSlash);
  const showInsert = !disabled && !source && !link && (insertOpen || slashActive);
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
  const blockActions: BlockAction[] = [
    {
      label: "段落",
      hint: "一般文字",
      search: "paragraph text",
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
      search: "bullet list",
      icon: List,
      run: () => editor.chain().focus().deleteRange(range).toggleBulletList().run(),
    },
    {
      label: "編號清單",
      hint: "有順序的步驟",
      search: "ordered list",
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
      search: "quote",
      icon: Quote,
      run: () => editor.chain().focus().deleteRange(range).toggleBlockquote().run(),
    },
    {
      label: "程式碼",
      hint: "程式碼區塊",
      search: "code",
      icon: SquareCode,
      run: () => editor.chain().focus().deleteRange(range).toggleCodeBlock().run(),
    },
    {
      label: "分隔線",
      hint: "段落之間的分隔",
      search: "divider rule hr",
      icon: Minus,
      run: () => editor.chain().focus().deleteRange(range).setHorizontalRule().run(),
    },
    {
      label: "表格",
      hint: "3 × 3 含標題列",
      search: "table",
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
  const blocks = [
    {
      label: "標題 2",
      icon: Heading2,
      active: state.h2,
      run: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
    },
    {
      label: "標題 3",
      icon: Heading3,
      active: state.h3,
      run: () => editor.chain().focus().toggleHeading({ level: 3 }).run(),
    },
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
      label: "引用",
      icon: Quote,
      active: state.quote,
      run: () => editor.chain().focus().toggleBlockquote().run(),
    },
  ];

  // Anchor the slash menu under the caret; the toolbar button opens it under the toolbar.
  let menuPosition: { top: number; left: number } | null = null;
  const root = editor.view.dom.closest("[data-editor-root]");
  if (showInsert && slashActive && !insertOpen && root && state.slash) {
    try {
      const caret = editor.view.coordsAtPos(state.slash.to);
      const box = root.getBoundingClientRect();
      menuPosition = {
        top: caret.bottom - box.top + 6,
        left: Math.max(0, Math.min(caret.left - box.left, box.width - 288)),
      };
    } catch {
      menuPosition = null;
    }
  }

  let safePreview = "";
  if (source) {
    try {
      safePreview = sanitizeEditorHtml(source.html);
    } catch {
      /* Apply reports size errors without rendering unsafe HTML. */
    }
  }
  const restoreFocus = (event: Event) => {
    event.preventDefault();
    editor.view.dom.focus();
  };
  return (
    <div
      data-editor-root=""
      className="relative flex min-w-0 flex-col"
      data-readonly={disabled ? "true" : undefined}
    >
      {!disabled && (
        <div className="sticky top-(--editor-toolbar-top,0px) z-10 -mx-1 mb-4 grid gap-1.5 bg-gradient-to-b from-(--editor-canvas,var(--card)) from-80% to-transparent px-1 pt-1 pb-2">
          <div
            className="flex items-center gap-0.5 overflow-x-auto rounded-lg border border-border bg-card p-1 shadow-soft [scrollbar-width:none]"
            role="toolbar"
            aria-label="編輯工具"
          >
            <button
              type="button"
              aria-expanded={Boolean(showInsert)}
              aria-haspopup="menu"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setInsertOpen(!insertOpen)}
              className="flex h-8 shrink-0 items-center gap-1 rounded-md bg-primary px-2.5 text-[13px] font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <Plus className="size-4" />
              插入
            </button>
            <ToolbarDivider />
            {blocks.map((item) => (
              <ToolButton key={item.label} {...item} />
            ))}
            <ToolbarDivider />
            {formats.map((item) => (
              <ToolButton key={item.label} {...item} />
            ))}
            <ToolButton label="連結" icon={Link2} active={state.link} run={openLink} />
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
          {state.table && (
            <div
              className="flex items-center gap-1 overflow-x-auto rounded-lg border border-border bg-card p-1 text-[13px] shadow-soft"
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
          {showInsert && !menuPosition && (
            <InsertMenu
              menuRef={menu}
              actions={visibleActions}
              reduced={Boolean(reducedMotion)}
              onDone={finishInsert}
              onEscape={() => {
                finishInsert();
                editor.commands.focus();
              }}
              className="absolute top-12 left-1"
            />
          )}
        </div>
      )}
      {error && !source && !link && (
        <output
          role="alert"
          className="mb-3 rounded-lg bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
        >
          {error}
        </output>
      )}
      <EditorContent editor={editor} className="min-w-0" />
      {showInsert && menuPosition && (
        <InsertMenu
          menuRef={menu}
          actions={visibleActions}
          reduced={Boolean(reducedMotion)}
          onDone={finishInsert}
          onEscape={() => {
            finishInsert();
            editor.commands.focus();
          }}
          className="absolute"
          style={menuPosition}
          empty={visibleActions.length === 0}
        />
      )}
      <BubbleMenu
        editor={editor}
        className="flex items-center gap-0.5 rounded-lg border border-border bg-popover p-1 shadow-float"
        options={{ placement: "top", offset: 8 }}
        shouldShow={({ editor, from, to }) =>
          !disabled &&
          !source &&
          !link &&
          editor.isEditable &&
          from !== to &&
          Boolean(editor.state.doc.textBetween(from, to).trim())
        }
      >
        {formats.map((item) => (
          <ToolButton key={item.label} {...item} />
        ))}
        <ToolButton label="連結" icon={Link2} active={state.link} run={openLink} />
      </BubbleMenu>

      <Dialog open={Boolean(source)} onOpenChange={(open) => !open && closeSource()}>
        <DialogContent
          className="sm:max-w-2xl"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            sourceInput.current?.focus();
          }}
          onCloseAutoFocus={restoreFocus}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle>{source?.editing ? "編輯 HTML 區塊" : "插入 HTML 區塊"}</DialogTitle>
            <DialogDescription>
              只套用到此區塊。腳本、嵌入、表單及不安全樣式會被移除；下方為清理後預覽。
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="html-block-source">HTML 原始碼</Label>
            <Textarea
              ref={sourceInput}
              id="html-block-source"
              value={source?.html ?? ""}
              maxLength={80000}
              rows={9}
              className="max-h-[40dvh] font-mono text-[13px]"
              onChange={(event) =>
                setSource((current) => (current ? { ...current, html: event.target.value } : null))
              }
            />
          </div>
          <div className="grid gap-2">
            <span className="text-xs font-medium text-muted-foreground">安全預覽</span>
            <div
              className="rich-text max-h-56 min-h-16 overflow-auto rounded-lg border border-dashed border-border bg-muted/40 p-4 text-sm"
              aria-label="安全 HTML 預覽"
              dangerouslySetInnerHTML={{ __html: safePreview }}
            />
          </div>
          {error && (
            <output role="alert" className="text-sm text-destructive">
              {error}
            </output>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={closeSource}>
              取消
            </Button>
            <Button type="button" disabled={disabled} onClick={applyHtml}>
              套用區塊
            </Button>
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
      className="grid size-8 shrink-0 place-items-center rounded-md text-foreground/75 transition-colors hover:bg-muted hover:text-foreground disabled:opacity-35 aria-pressed:bg-accent aria-pressed:text-accent-foreground"
    >
      <Icon className="size-4" aria-hidden />
      <span className="sr-only">{label}</span>
    </button>
  );
}

function InsertMenu({
  menuRef,
  actions,
  reduced,
  onDone,
  onEscape,
  className,
  style,
  empty,
}: {
  menuRef: React.RefObject<HTMLDivElement | null>;
  actions: BlockAction[];
  reduced: boolean;
  onDone: () => void;
  onEscape: () => void;
  className?: string;
  style?: React.CSSProperties;
  empty?: boolean;
}) {
  return (
    <motion.div
      ref={menuRef}
      role="menu"
      tabIndex={-1}
      aria-label="插入區塊"
      initial={reduced ? false : { opacity: 0, y: -4, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
      style={style}
      className={cn(
        "z-20 max-h-80 w-72 origin-top-left overflow-y-auto rounded-xl border border-border bg-popover p-1.5 shadow-float",
        className,
      )}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onEscape();
        }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
          const next =
            (buttons.indexOf(document.activeElement as HTMLButtonElement) +
              (event.key === "ArrowDown" ? 1 : -1) +
              buttons.length) %
            buttons.length;
          buttons[next]?.focus();
        }
      }}
    >
      <p className="px-2 pt-1 pb-1.5 text-[11px] font-medium text-muted-foreground">
        {empty ? "沒有符合的區塊" : "插入區塊 · 也可輸入 / 搜尋"}
      </p>
      {actions.map((action) => {
        const Icon = action.icon;
        return (
          <button
            key={action.label}
            type="button"
            role="menuitem"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              action.run();
              onDone();
            }}
            className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left outline-none hover:bg-muted focus-visible:bg-muted"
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
        onClick={onDone}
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
      <span className="h-10 rounded-lg bg-muted" />
      <span className="h-4 w-3/4 rounded bg-muted" />
      <span className="h-4 w-2/3 rounded bg-muted" />
      <span className="sr-only">編輯器載入中…</span>
    </output>
  );
}
