import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { Dialog, DialogHeading, DialogDescription, DialogDismiss, Button } from "@ariakit/react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { ContentEditorProps } from "./content-editor";
import { createEditorExtensions, type HtmlBlockEdit } from "./tiptap-extensions";
import { prepareEditorHtml, sanitizeEditorHtml } from "./tiptap-html";
import { isAllowedContentHref } from "./content-links";
import styles from "./block-editor.module.css";

type Source = { html: string; from: number; to: number; editing: boolean };
type LinkDraft = { href: string; from: number; to: number };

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
      attributes: { "aria-labelledby": "content-body-label" },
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
      <section className={styles.editor}>
        <p role="alert">{initial.error}</p>
        <textarea aria-label="保留的原始內容" readOnly value={value} />
      </section>
    );
  if (!editor || !state) return <output>編輯器載入中…</output>;

  const slashKey = state.slash ? `${state.slash.from}:${state.slash.to}:${state.slash.query}` : "";
  const showInsert =
    !disabled && !source && !link && (insertOpen || (state.slash && slashKey !== dismissedSlash));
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
  const blockActions = [
    {
      label: "段落",
      search: "paragraph text",
      run: () => editor.chain().focus().deleteRange(range).setParagraph().run(),
    },
    ...([1, 2, 3, 4] as const).map((level) => ({
      label: `標題 ${level}`,
      search: `heading h${level}`,
      run: () => editor.chain().focus().deleteRange(range).setHeading({ level }).run(),
    })),
    {
      label: "項目清單",
      search: "bullet list",
      run: () => editor.chain().focus().deleteRange(range).toggleBulletList().run(),
    },
    {
      label: "編號清單",
      search: "ordered list",
      run: () => editor.chain().focus().deleteRange(range).toggleOrderedList().run(),
    },
    {
      label: "待辦清單",
      search: "task checklist",
      run: () => editor.chain().focus().deleteRange(range).toggleTaskList().run(),
    },
    {
      label: "引用",
      search: "quote",
      run: () => editor.chain().focus().deleteRange(range).toggleBlockquote().run(),
    },
    {
      label: "程式碼",
      search: "code",
      run: () => editor.chain().focus().deleteRange(range).toggleCodeBlock().run(),
    },
    {
      label: "分隔線",
      search: "divider rule",
      run: () => editor.chain().focus().deleteRange(range).setHorizontalRule().run(),
    },
    {
      label: "表格",
      search: "table",
      run: () =>
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
          .run(),
    },
    { label: "HTML 區塊", search: "html custom", run: openHtml },
  ];
  const formats = [
    {
      label: "粗體",
      text: "B",
      active: state.bold,
      run: () => editor.chain().focus().toggleBold().run(),
    },
    {
      label: "斜體",
      text: "I",
      active: state.italic,
      run: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      label: "底線",
      text: "U",
      active: state.underline,
      run: () => editor.chain().focus().toggleUnderline().run(),
    },
    {
      label: "刪除線",
      text: "S",
      active: state.strike,
      run: () => editor.chain().focus().toggleStrike().run(),
    },
    {
      label: "行內程式碼",
      text: "<>",
      active: state.code,
      run: () => editor.chain().focus().toggleCode().run(),
    },
  ];
  let safePreview = "";
  if (source) {
    try {
      safePreview = sanitizeEditorHtml(source.html);
    } catch {
      /* Apply reports size errors without rendering unsafe HTML. */
    }
  }
  return (
    <div className={styles.editor} data-readonly={disabled ? "true" : undefined}>
      {error && !source && !link && (
        <output role="alert" className={styles.error}>
          {error}
        </output>
      )}
      <EditorContent editor={editor} className={styles.surface} />
      <BubbleMenu
        editor={editor}
        className={styles.bubble}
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
        {formats.map((format) => (
          <button
            key={format.label}
            type="button"
            aria-label={format.label}
            title={format.label}
            aria-pressed={format.active}
            onMouseDown={(event) => event.preventDefault()}
            onClick={format.run}
          >
            {format.text}
          </button>
        ))}
        <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={openLink}>
          連結
        </button>
      </BubbleMenu>
      {!disabled && (
        <div className={styles.dock}>
          {showInsert && (
            <div
              ref={menu}
              className={styles.insertMenu}
              role="menu"
              tabIndex={-1}
              aria-label="插入區塊"
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  finishInsert();
                  editor.commands.focus();
                }
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  const buttons = [
                    ...event.currentTarget.querySelectorAll<HTMLButtonElement>("button"),
                  ];
                  const next =
                    (buttons.indexOf(document.activeElement as HTMLButtonElement) +
                      (event.key === "ArrowDown" ? 1 : -1) +
                      buttons.length) %
                    buttons.length;
                  buttons[next]?.focus();
                }
              }}
            >
              {blockActions
                .filter(
                  (action) =>
                    insertOpen ||
                    !state.slash?.query ||
                    `${action.label} ${action.search}`
                      .toLowerCase()
                      .includes(state.slash.query.toLowerCase()),
                )
                .map((action) => (
                  <button
                    key={action.label}
                    type="button"
                    role="menuitem"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      action.run();
                      finishInsert();
                    }}
                  >
                    {action.label}
                  </button>
                ))}
              <button type="button" role="menuitem" onClick={finishInsert}>
                取消
              </button>
            </div>
          )}
          <div className={styles.toolbar} role="toolbar" aria-label="編輯工具">
            <button
              type="button"
              aria-expanded={Boolean(showInsert)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setInsertOpen(!insertOpen)}
            >
              ＋ 區塊
            </button>
            {formats.map((format) => (
              <button
                key={format.label}
                type="button"
                aria-label={format.label}
                title={format.label}
                aria-pressed={format.active}
                onMouseDown={(event) => event.preventDefault()}
                onClick={format.run}
              >
                {format.text}
              </button>
            ))}
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={openLink}
            >
              連結
            </button>
            <button
              type="button"
              disabled={!state.undo}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => editor.chain().focus().undo().run()}
            >
              復原
            </button>
            <button
              type="button"
              disabled={!state.redo}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => editor.chain().focus().redo().run()}
            >
              重做
            </button>
          </div>
          {state.table && (
            <div className={styles.toolbar} role="toolbar" aria-label="表格工具">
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
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <Dialog
        open={Boolean(source)}
        onClose={closeSource}
        unmountOnHide
        initialFocus={sourceInput}
        finalFocus={editor.view.dom}
        backdrop={<div className={styles.backdrop} />}
        hideOnInteractOutside={false}
        render={
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.16 }}
          />
        }
        className={styles.source}
      >
        <DialogHeading>{source?.editing ? "編輯 HTML 區塊" : "插入 HTML 區塊"}</DialogHeading>
        <DialogDescription>
          只套用到此區塊。腳本、嵌入、表單及不安全樣式會被移除；下方為清理後預覽。
        </DialogDescription>
        <label htmlFor="html-block-source">HTML 原始碼</label>
        <textarea
          ref={sourceInput}
          id="html-block-source"
          value={source?.html ?? ""}
          maxLength={80000}
          rows={10}
          onChange={(event) =>
            setSource((current) => (current ? { ...current, html: event.target.value } : null))
          }
        />
        <div
          className={styles.preview}
          aria-label="安全 HTML 預覽"
          dangerouslySetInnerHTML={{ __html: safePreview }}
        />
        {error && <output role="alert">{error}</output>}
        <div className={styles.sourceActions}>
          <Button type="button" disabled={disabled} onClick={applyHtml}>
            套用區塊
          </Button>
          <DialogDismiss type="button">取消</DialogDismiss>
        </div>
      </Dialog>
      <Dialog
        open={Boolean(link)}
        onClose={closeLink}
        unmountOnHide
        initialFocus={linkInput}
        finalFocus={editor.view.dom}
        backdrop={<div className={styles.backdrop} />}
        hideOnInteractOutside={false}
        render={
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.16 }}
          />
        }
        className={`${styles.source} ${styles.linkDialog}`}
      >
        <DialogHeading>編輯連結</DialogHeading>
        <DialogDescription>輸入網站、站內、郵件或電話連結；清空網址可移除連結。</DialogDescription>
        <label htmlFor="editor-link-url">連結網址</label>
        <input
          ref={linkInput}
          id="editor-link-url"
          type="text"
          inputMode="url"
          autoComplete="off"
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
          <output id="editor-link-error" role="alert">
            {error}
          </output>
        )}
        <div className={styles.sourceActions}>
          <Button type="button" disabled={disabled} onClick={applyLink}>
            套用連結
          </Button>
          <DialogDismiss type="button">取消</DialogDismiss>
        </div>
      </Dialog>
    </div>
  );
}
