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
import { attachBlockReorder } from "@/features/rich-text/lib/editor-block-reorder";
import type { Node as PmNode } from "@tiptap/pm/model";
import {
  Bold,
  Code,
  FileCode2,
  Heading2,
  Heading3,
  Heading4,
  ImagePlus,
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
  Underline,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import type { ContentEditorProps } from "./content-editor";
import {
  ContentImage,
  createEditorExtensions,
  SavedCodeBlock,
  type HtmlBlockEdit,
} from "@/features/rich-text/lib/tiptap-extensions";
import {
  addUploadPlaceholder,
  ImageUploadPlaceholders,
  promptAltFor,
  removeUploadPlaceholder,
  uploadPlaceholderPosition,
} from "@/features/rich-text/lib/image-upload";
import { contentImageAccept, contentImageLimits } from "@/features/rich-text/lib/content-images";
import { uploadContentImage } from "@/features/rich-text/server/content-images.functions";
import { ImageView } from "./editor-image";
import {
  HtmlInputError,
  prepareEditorHtml,
  sanitizeEditorHtml,
} from "@/features/rich-text/lib/tiptap-html";
import { isAllowedContentHref } from "@/features/rich-text/lib/content-links";
import { HtmlCodeEditor } from "./html-code-editor";
import { EditorToolbar } from "./editor-toolbar";
import { CodeBlockView } from "./editor-code-block";
import { cn } from "@/lib/utils";
import { Button } from "@ncku-hsulab/ui/button";
import { Textarea } from "@ncku-hsulab/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@ncku-hsulab/ui/dialog";
import { LinkEditor, LinkDraft, normalizeHref } from "./link-editor";
import { LinkCard } from "./link-card";
import { CaretMenu } from "./caret-menu";
import { editorScrollRoot, editingArea } from "@/features/rich-text/lib/editor-viewport";
import { InsertMenu, BlockAction } from "./insert-menu";
import { BlockGrip } from "./block-grip";
import { ToolButton, EditorSkeleton, removedMarkup } from "./editor-parts";

type Source = { html: string; from: number; to: number; editing: boolean };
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
const EditorImage = ContentImage.extend({
  addNodeView: () => ReactNodeViewRenderer(ImageView),
});

const uploadErrors: Record<string, string> = {
  TOO_LARGE: `圖片超過 ${contentImageLimits.maxBytes / 1024 / 1024} MB，請先縮小再上傳。`,
  UNSUPPORTED: "只能上傳 JPEG、PNG、WebP、GIF、HEIC 或 AVIF 圖片。",
  INVALID: "無法讀取這張圖片，檔案可能已損毀。",
  RATE_LIMIT: "短時間內上傳太多圖片，請稍後再試，或先使用已上傳的圖片。",
  FORBIDDEN: "登入已失效，請重新登入後再上傳。",
  UNAVAILABLE: "暫時無法上傳圖片，請稍後再試。",
};
const isImageFile = (file: File) =>
  file.type.startsWith("image/") || /\.(heic|heif|avif)$/i.test(file.name);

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
  images = false,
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
  const [coarse, setCoarse] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [touchMenu, setTouchMenu] = useState(false);
  const [touchGrip, setTouchGrip] = useState<{
    block: NonNullable<HoveredBlock>;
    top: number;
    left: number;
  } | null>(null);
  const dock = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const [sourcePane, setSourcePane] = useState<"code" | "preview">("code");
  const linkInput = useRef<HTMLInputElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  // Paste and drop handlers are created once; they call the current uploader.
  const uploader = useRef<(files: File[], at?: number) => boolean>(() => false);
  const menuId = useId();
  const reducedMotion = useReducedMotion();
  const editor = useEditor({
    extensions: [
      ...createEditorExtensions(({ position, html }: HtmlBlockEdit) => {
        setSource({ html, from: position, to: position + 1, editing: true });
        onSourceModeChange(true);
      }).map((extension) =>
        // Editor-only: code blocks get a language picker and images an alt-text field; saved
        // HTML is unchanged.
        extension.name === "codeBlock"
          ? EditorCodeBlock
          : extension.name === "image"
            ? EditorImage
            : extension,
      ),
      ImageUploadPlaceholders,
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
      scrollThreshold: { top: 72, bottom: 84, left: 0, right: 0 },
      scrollMargin: { top: 88, bottom: 100, left: 0, right: 0 },
      transformPastedHTML: prepareEditorHtml,
      handlePaste: (_view, event) => {
        const files = [...(event.clipboardData?.files ?? [])].filter(isImageFile);
        return files.length > 0 && uploader.current(files);
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved) return false;
        const files = [...(event.dataTransfer?.files ?? [])].filter(isImageFile);
        if (!files.length) return false;
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        event.preventDefault();
        return uploader.current(files, at);
      },
      // While the slash menu is open, the caret stays in the editor (Notion-style):
      // arrows move the highlight, Enter inserts, Escape dismisses.
      handleKeyDown: (_view, event) => {
        if (event.isComposing || _view.composing || event.keyCode === 229) return false;
        // The handler is created once, so it reads the rendered menu instead of React state.
        const menu = document.querySelector<HTMLElement>(`[data-insert-menu="${menuId}"]`);
        if (!menu || menu.closest('[data-state="closed"]')) return false;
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
  /**
   * Uploads images in order, each into a placeholder after the block at `at` (default: the
   * caret's block). The image's alt field takes focus once it lands.
   */
  useLayoutEffect(() => {
    uploader.current = (files, at) => uploadImages(files, at);
  });
  const openImagePicker = useCallback(() => filePicker.current?.click(), []);
  function uploadImages(files: File[], at?: number): boolean {
    if (!images || disabled || !editor?.isEditable) return false;
    const { doc } = editor.state;
    const $at = doc.resolve(
      Math.max(0, Math.min(at ?? editor.state.selection.to, doc.content.size)),
    );
    // An empty line takes the image above it (the line stays for typing on); otherwise the
    // image goes after the block.
    const emptyLine =
      $at.depth === 1 && $at.parent.type.name === "paragraph" && $at.parent.content.size === 0;
    const pos = !$at.depth ? $at.pos : emptyLine ? $at.before(1) : $at.after(1);
    const queue = files.map((file) => ({ file, id: crypto.randomUUID() }));
    for (const { file, id } of queue)
      editor.view.dispatch(addUploadPlaceholder(editor.state, id, pos, file.name));
    void (async () => {
      for (const { file, id } of queue) {
        let result: Awaited<ReturnType<typeof uploadContentImage>>;
        if (file.size > contentImageLimits.maxBytes) result = { ok: false, error: "TOO_LARGE" };
        else
          try {
            const form = new FormData();
            form.set("file", file);
            result = await uploadContentImage({ data: form });
          } catch {
            result = { ok: false, error: "UNAVAILABLE" };
          }
        if (editor.isDestroyed) return;
        const where = uploadPlaceholderPosition(editor.state, id);
        editor.view.dispatch(removeUploadPlaceholder(editor.state, id));
        if (!result.ok) {
          toast.error(`「${file.name}」上傳失敗`, { description: uploadErrors[result.error] });
          continue;
        }
        if (where === null) continue;
        const { url, width, height } = result.image;
        promptAltFor(url);
        editor
          .chain()
          .insertContentAt(where, { type: "image", attrs: { src: url, width, height, alt: null } })
          .run();
      }
    })();
    return true;
  }
  // One reorder engine per editor; handles read it when pressed.
  const reorder = useRef<ReturnType<typeof attachBlockReorder> | null>(null);
  useEffect(() => {
    if (!editor || disabled) return;
    const attached = attachBlockReorder(editor);
    reorder.current = attached;
    const off = attached.onDragChange(setDragging);
    return () => {
      off();
      attached.destroy();
      reorder.current = null;
    };
  }, [editor, disabled]);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(pointer: coarse)");
    const sync = () => setCoarse(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  // Phones: keep the toolbar on top of the on-screen keyboard (iOS overlays it on the page).
  const [keyboardInset, setKeyboardInset] = useState(0);
  useEffect(() => {
    const visual = window.visualViewport;
    if (!coarse || !visual) return;
    const sync = () => {
      const inset = window.innerHeight - visual.height - visual.offsetTop;
      setKeyboardInset(inset > 80 ? Math.round(inset) : 0);
    };
    sync();
    visual.addEventListener("resize", sync);
    visual.addEventListener("scroll", sync);
    return () => {
      visual.removeEventListener("resize", sync);
      visual.removeEventListener("scroll", sync);
    };
  }, [coarse]);
  // A visual viewport resize does not trigger ProseMirror's own scroll-into-view.
  // Move the writing pane only on input or keyboard changes, never on manual scrolling.
  useLayoutEffect(() => {
    const root = editorScrollRoot();
    if (!root || !editor || !state?.focused || disabled || source || link) return;
    let frame = 0;
    const reveal = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        if (editor.isDestroyed || !editor.isFocused || !editor.state.selection.empty) return;
        const caret = editor.view.coordsAtPos(editor.state.selection.head);
        const area = editingArea(dock.current);
        if (area.bottom - area.top < caret.bottom - caret.top + 24) return;
        if (caret.bottom > area.bottom - 12) root.scrollTop += caret.bottom - area.bottom + 12;
        else if (caret.top < area.top + 12) root.scrollTop += caret.top - area.top - 12;
      });
    };
    reveal();
    editor.on("selectionUpdate", reveal);
    return () => {
      editor.off("selectionUpdate", reveal);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [editor, disabled, source, link, state?.focused, state?.table, keyboardInset]);
  // Touch has no hover: the handle follows the block holding the caret, in the left gutter.
  const caretBlock = useEditorState({
    editor,
    selector: ({ editor }) => {
      if (!editor) return -1;
      const { $from } = editor.state.selection;
      return $from.depth ? $from.before(1) : -1;
    },
  });
  const docVersion = useEditorState({
    editor,
    selector: ({ editor }) => editor?.state.doc,
    equalityFn: (a, b) => a === b,
  });
  useLayoutEffect(() => {
    if (!coarse || !editor || disabled || dragging) return;
    const place = () => {
      const node = caretBlock >= 0 ? editor.state.doc.nodeAt(caretBlock) : null;
      const dom = node ? editor.view.nodeDOM(caretBlock) : null;
      const host = shell.current;
      if (!node || !(dom instanceof HTMLElement) || !host) return setTouchGrip(null);
      const box = host.getBoundingClientRect();
      const rect = dom.getBoundingClientRect();
      const lineHeight = parseFloat(getComputedStyle(dom).lineHeight) || 28;
      setTouchGrip({
        block: { node, pos: caretBlock },
        top: rect.top - box.top + Math.min(rect.height, lineHeight) / 2 - 16,
        // Just left of the text, in the page margin.
        left: rect.left - box.left - 22,
      });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [coarse, editor, disabled, dragging, caretBlock, docVersion]);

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
      if (!probe.textContent?.trim()) throw new HtmlInputError("請輸入含文字內容的安全 HTML。");
      // Source mode pauses native edits and autosave, so this range remains stable.
      editor.setEditable(true, false);
      const inserted = editor.commands.insertContentAt(
        { from: source.from, to: source.to },
        { type: "htmlBlock", attrs: { html } },
      );
      if (!inserted) {
        editor.setEditable(false, false);
        throw new HtmlInputError("無法插入這個區塊。");
      }
      closeSource();
    } catch (cause) {
      setError(cause instanceof HtmlInputError ? cause.message : "無法套用 HTML。");
    }
  }
  function openLink() {
    if (!editor || disabled) return;
    // Caret inside an existing link edits the whole link, like Notion.
    if (editor.state.selection.empty && editor.isActive("link"))
      editor.chain().extendMarkRange("link").run();
    const { from, to } = editor.state.selection;
    setLink({
      href: String(editor.getAttributes("link").href ?? ""),
      text: editor.state.doc.textBetween(from, to, " "),
      from,
      to,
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
    const href = normalizeHref(override ?? link.href);
    if (href && !isAllowedContentHref(href)) {
      setError("請使用安全的網站、站內、郵件或電話連結。");
      return;
    }
    editor.setEditable(true, false);
    const range = { from: link.from, to: link.to };
    if (!href) {
      editor.chain().setTextSelection(range).extendMarkRange("link").unsetLink().run();
      return closeLink();
    }
    const original = editor.state.doc.textBetween(link.from, link.to, " ");
    // With nothing selected the link needs words: what was typed, or the address itself.
    const text = link.text.trim() || original || href.replace(/^(mailto|tel):/, "");
    if (text === original)
      editor.chain().setTextSelection(range).extendMarkRange("link").setLink({ href }).run();
    else
      editor
        .chain()
        .insertContentAt(range, { type: "text", text, marks: [{ type: "link", attrs: { href } }] })
        // Typing after the link continues as plain text.
        .setTextSelection(link.from + text.length)
        .unsetMark("link")
        .run();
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
    ...(images
      ? [
          {
            label: "圖片",
            hint: "上傳圖片，也可以直接貼上或拖曳",
            search: "image picture photo img upload 圖片 照片",
            icon: ImagePlus,
            run: () => {
              editor.chain().focus().deleteRange(range).run();
              openImagePicker();
            },
          },
        ]
      : []),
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

  // Flip inside the writing area, leaving both the pinned header and the dock clear.
  const bubbleBounds = () => {
    const { top, bottom, left, right } = editingArea(dock.current);
    return {
      rootBoundary: { x: left, y: top, width: right - left, height: Math.max(0, bottom - top) },
      padding: 16,
    };
  };
  const hideBubble = Boolean(dockTab || dragging || source || link || disabled);
  const bubbleOptions = {
    scrollTarget: editorScrollRoot() ?? window,
    flip: bubbleBounds,
    shift: bubbleBounds,
    hide: bubbleBounds,
  };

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
  const menu =
    showInsert && state.slash ? (
      <CaretMenu
        editor={editor}
        position={state.slash.to}
        dock={dock}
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
      />
    ) : null;

  return (
    <div
      ref={shell}
      className="relative flex min-h-(--editor-min-height,14rem) min-w-0 flex-1 flex-col"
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
            <BlockGrip editor={editor} block={hovered} reorder={reorder} blockTypes={blockTypes} />
          </div>
        </DragHandle>
      )}
      {!disabled && coarse && touchGrip && (state.focused || touchMenu || dragging) && (
        <BlockGrip
          touch
          editor={editor}
          block={touchGrip.block}
          reorder={reorder}
          blockTypes={blockTypes}
          onMenuChange={setTouchMenu}
          className="absolute z-10"
          style={{ top: touchGrip.top, left: touchGrip.left }}
        />
      )}
      {/* Phones leave room under the text for the floating toolbar. */}
      <EditorContent
        editor={editor}
        style={
          keyboardInset && state.focused
            ? { paddingBottom: keyboardInset + (state.table ? 144 : 96) }
            : undefined
        }
        className={cn("min-w-0 pb-4", state.table ? "max-lg:pb-36" : "max-lg:pb-24")}
      />
      <BubbleMenu
        editor={editor}
        pluginKey="linkBubble"
        className={hideBubble ? "hidden" : "z-20"}
        resizeDelay={16}
        options={{ ...bubbleOptions, placement: "bottom-start", offset: 8 }}
        shouldShow={({ editor }) =>
          !disabled &&
          !source &&
          !link &&
          !dockTab &&
          !dragging &&
          editor.isEditable &&
          editor.isFocused &&
          editor.state.selection.empty &&
          editor.isActive("link")
        }
      >
        <LinkCard
          href={String(editor.getAttributes("link").href ?? "")}
          onEdit={openLink}
          onRemove={() => editor.chain().focus().extendMarkRange("link").unsetLink().run()}
        />
      </BubbleMenu>
      <BubbleMenu
        editor={editor}
        className={
          hideBubble
            ? "hidden"
            : "z-20 flex max-w-[calc(100vw-1rem)] items-center gap-0.5 overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-xl bg-popover p-1 shadow-float no-scrollbar"
        }
        // Phones show their own copy/paste callout above a selection; stay below it.
        resizeDelay={16}
        options={{
          ...bubbleOptions,
          placement: coarse ? "bottom" : "top",
          offset: coarse ? 14 : 8,
        }}
        shouldShow={({ editor, from, to }) =>
          !disabled &&
          !source &&
          !link &&
          !dockTab &&
          editor.isEditable &&
          editor.isFocused &&
          !dragging &&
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
        <div
          ref={dock}
          // Phones: pinned to the screen so it floats in one place; wide screens: sticky in the column.
          className="pointer-events-none z-20 grid grid-cols-[minmax(0,1fr)] justify-items-center gap-2 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-[max(var(--editor-dock-offset,1rem),env(safe-area-inset-bottom))] max-lg:px-3 lg:sticky lg:bottom-(--editor-dock-offset,1rem) lg:mt-auto lg:pt-6"
          style={keyboardInset && state.focused ? { bottom: keyboardInset + 8 } : undefined}
        >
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
              {
                id: "link",
                label: "連結",
                icon: Link2,
                active: state.focused && state.link,
                onSelect: openLink,
              },
              ...(images
                ? [
                    {
                      id: "image",
                      label: "插入圖片",
                      icon: ImagePlus,
                      onSelect: openImagePicker,
                    },
                  ]
                : []),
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
                  <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] max-h-[min(60dvh,420px,var(--radix-popover-content-available-height))] overscroll-contain gap-0.5 overflow-y-auto p-1.5">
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
      {images && (
        <input
          ref={filePicker}
          type="file"
          accept={contentImageAccept}
          multiple
          hidden
          tabIndex={-1}
          aria-hidden
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            event.target.value = "";
            if (files.length) uploadImages(files);
          }}
        />
      )}

      <Dialog open={Boolean(source)} onOpenChange={(open) => !open && closeSource()}>
        <DialogContent
          className="flex max-h-[min(92dvh,calc(var(--dialog-viewport-height,100dvh)-2rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl"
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
                  <article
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
            onChange={(patch) => {
              setLink((current) => (current ? { ...current, ...patch } : null));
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
