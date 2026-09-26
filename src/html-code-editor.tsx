import { useEffect, useRef } from "react";
import { basicSetup } from "codemirror";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { html } from "@codemirror/lang-html";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";

/** VS Code "Dark+" palette. */
const darkPlus = EditorView.theme(
  {
    "&": {
      height: "100%",
      backgroundColor: "#1e1e1e",
      color: "#d4d4d4",
      fontSize: "13px",
    },
    ".cm-scroller": {
      fontFamily: '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
      lineHeight: "1.65",
    },
    ".cm-content": { caretColor: "#aeafad", padding: "10px 0" },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: "#aeafad", borderLeftWidth: "2px" },
    "&.cm-focused": { outline: "none" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
      backgroundColor: "#264f78 !important",
    },
    ".cm-activeLine": { backgroundColor: "#2a2d2e" },
    ".cm-gutters": {
      backgroundColor: "#1e1e1e",
      color: "#6e7681",
      border: "none",
      paddingRight: "6px",
    },
    ".cm-activeLineGutter": { backgroundColor: "#1e1e1e", color: "#c6c6c6" },
    ".cm-matchingBracket, .cm-nonmatchingBracket": {
      backgroundColor: "#0064001a",
      outline: "1px solid #888888",
    },
    ".cm-foldPlaceholder": { backgroundColor: "#3a3d41", border: "none", color: "#c5c5c5" },
    ".cm-tooltip": {
      backgroundColor: "#252526",
      border: "1px solid #454545",
      color: "#cccccc",
    },
    ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
      backgroundColor: "#04395e",
      color: "#ffffff",
    },
    ".cm-searchMatch": { backgroundColor: "#623315", outline: "1px solid #a8ac94" },
    ".cm-panels": { backgroundColor: "#252526", color: "#cccccc" },
  },
  { dark: true },
);

const darkPlusHighlight = HighlightStyle.define([
  { tag: [t.tagName, t.standard(t.tagName)], color: "#569cd6" },
  { tag: t.angleBracket, color: "#808080" },
  { tag: t.attributeName, color: "#9cdcfe" },
  { tag: [t.attributeValue, t.string], color: "#ce9178" },
  { tag: t.comment, color: "#6a9955", fontStyle: "italic" },
  { tag: [t.keyword, t.controlKeyword], color: "#c586c0" },
  { tag: [t.number, t.bool], color: "#b5cea8" },
  { tag: [t.propertyName, t.variableName], color: "#9cdcfe" },
  { tag: [t.className, t.typeName], color: "#4ec9b0" },
  { tag: t.function(t.variableName), color: "#dcdcaa" },
  { tag: [t.processingInstruction, t.documentMeta], color: "#808080" },
  { tag: t.invalid, color: "#f44747" },
]);

export function HtmlCodeEditor({
  value,
  onChange,
  onSubmit,
  label,
  focusOnMount,
}: {
  value: string;
  onChange: (value: string) => void;
  /** Cmd/Ctrl+Enter. */
  onSubmit: () => void;
  label: string;
  focusOnMount?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const handlers = useRef({ onChange, onSubmit });
  useEffect(() => {
    handlers.current = { onChange, onSubmit };
  }, [onChange, onSubmit]);

  useEffect(() => {
    if (!host.current) return;
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          keymap.of([
            {
              key: "Mod-Enter",
              run: () => {
                handlers.current.onSubmit();
                return true;
              },
            },
          ]),
          basicSetup,
          html({ autoCloseTags: true }),
          darkPlus,
          syntaxHighlighting(darkPlusHighlight),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ "aria-label": label }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) handlers.current.onChange(update.state.doc.toString());
          }),
        ],
      }),
    });
    if (focusOnMount) view.focus();
    return () => view.destroy();
    // The editor owns its document after mount; parents remount it (key) to load new text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={host} className="h-full min-h-0 overflow-hidden" />;
}
