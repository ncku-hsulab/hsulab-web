import { Extension, Node, mergeAttributes } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { TableKit } from "@tiptap/extension-table";
import { TextStyle, Color, BackgroundColor } from "@tiptap/extension-text-style";
import TextAlign from "@tiptap/extension-text-align";
import { OrderedList, TaskItem, TaskList } from "@tiptap/extension-list";
import { common, createLowlight } from "lowlight";
import { htmlBlockElement, sanitizeEditorHtml } from "./tiptap-html";
import { isAllowedContentHref } from "./content-links";
import { contentImageId, contentImagePath } from "./content-images";

export type HtmlBlockEdit = { position: number; html: string };
const lowlight = createLowlight(common);
const BlockColors = Extension.create({
  name: "blockColors",
  addGlobalAttributes: () => [
    {
      types: [
        "paragraph",
        "heading",
        "blockquote",
        "listItem",
        "taskItem",
        "tableCell",
        "tableHeader",
      ],
      attributes: {
        textColor: {
          default: null,
          parseHTML: (element) => element.style.color || null,
          renderHTML: (attrs) => (attrs.textColor ? { style: `color: ${attrs.textColor}` } : {}),
        },
        backgroundColor: {
          default: null,
          parseHTML: (element) => element.style.backgroundColor || null,
          renderHTML: (attrs) =>
            attrs.backgroundColor ? { style: `background-color: ${attrs.backgroundColor}` } : {},
        },
      },
    },
  ],
});
export const SavedCodeBlock = CodeBlockLowlight.extend({
  addAttributes() {
    return {
      language: {
        default: null,
        rendered: false,
        parseHTML: (element) =>
          element.querySelector("code")?.getAttribute("data-language") ??
          element.querySelector("code")?.className.match(/language-([\w+-]+)/)?.[1] ??
          null,
      },
    };
  },
  renderHTML: ({ node, HTMLAttributes }) => [
    "pre",
    HTMLAttributes,
    ["code", { "data-language": node.attrs.language }, 0],
  ],
}).configure({ lowlight });
const SavedOrderedList = OrderedList.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      start: {
        default: 1,
        parseHTML: (element) =>
          Number(element.getAttribute("data-start") ?? element.getAttribute("start")) || 1,
        renderHTML: (attrs) => ({ start: attrs.start, "data-start": attrs.start }),
      },
    };
  },
});
const SavedTaskList = TaskList.extend({
  parseHTML: () => [
    {
      tag: "ul",
      priority: 60,
      getAttrs: (element) =>
        element.matches('[data-type="taskList"]') ||
        element.querySelector(
          ':scope > li > input[type="checkbox"], :scope > li > label > input[type="checkbox"]',
        )
          ? {}
          : false,
    },
  ],
});
const SavedTaskItem = TaskItem.extend({
  addAttributes: () => ({
    checked: {
      default: false,
      parseHTML: (element) =>
        element.getAttribute("data-checked") === "true" ||
        Boolean(
          element.querySelector(
            ':scope > input[type="checkbox"][checked], :scope > label > input[type="checkbox"][checked]',
          ),
        ),
      renderHTML: (attrs) => ({ "data-checked": attrs.checked }),
    },
  }),
  parseHTML: () => [
    {
      tag: "li",
      priority: 60,
      getAttrs: (element) =>
        element.matches('[data-type="taskItem"]') ||
        element.querySelector(
          ':scope > input[type="checkbox"], :scope > label > input[type="checkbox"]',
        )
          ? {}
          : false,
    },
  ],
  renderHTML: ({ node, HTMLAttributes }) => [
    "li",
    mergeAttributes(HTMLAttributes, { "data-type": "taskItem" }),
    ["input", { type: "checkbox", disabled: "", ...(node.attrs.checked ? { checked: "" } : {}) }],
    ["div", 0],
  ],
}).configure({ nested: true });

const positive = (value: string | null) => {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
};

/**
 * An uploaded image (block). Only `/media/content/<id>` sources parse, so pasted HTML with
 * external images drops them; the server checks the id and sets the stored size on save.
 */
export const ContentImage = Node.create({
  name: "image",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes: () => ({
    src: {
      default: null,
      parseHTML: (element) => {
        const id = contentImageId(element.getAttribute("src"));
        return id ? contentImagePath(id) : null;
      },
    },
    alt: {
      default: null,
      parseHTML: (element) => element.getAttribute("alt")?.replace(/\s+/g, " ").trim() || null,
    },
    width: { default: null, parseHTML: (element) => positive(element.getAttribute("width")) },
    height: { default: null, parseHTML: (element) => positive(element.getAttribute("height")) },
  }),
  parseHTML: () => [
    {
      tag: "img[src]",
      getAttrs: (element) => (contentImageId(element.getAttribute("src")) ? {} : false),
    },
  ],
  renderHTML: ({ HTMLAttributes }) => ["img", HTMLAttributes],
});

export function createEditorExtensions(onEditHtml?: (block: HtmlBlockEdit) => void) {
  const HtmlBlock = Node.create({
    name: "htmlBlock",
    group: "block",
    atom: true,
    draggable: true,
    isolating: true,
    addAttributes: () => ({ html: { default: "", rendered: false } }),
    parseHTML: () => [
      {
        tag: "div[data-html-block]",
        priority: 100,
        getAttrs: (element) => ({ html: sanitizeEditorHtml(element.innerHTML) }),
      },
      {
        tag: "details",
        priority: 100,
        getAttrs: (element) => ({ html: sanitizeEditorHtml(element.outerHTML) }),
      },
    ],
    renderHTML: ({ node }) => htmlBlockElement(String(node.attrs.html)),
    addNodeView() {
      return ({ node, getPos, editor }) => {
        const dom = document.createElement("section");
        dom.className = "tiptap-html-block";
        dom.contentEditable = "false";
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "HTML 區塊 · 編輯原始碼";
        button.onclick = () => {
          const position = getPos();
          if (editor.isEditable && position !== undefined)
            onEditHtml?.({ position, html: String(node.attrs.html) });
        };
        dom.append(button, htmlBlockElement(String(node.attrs.html)));
        return {
          dom,
          stopEvent: (event) => button.contains(event.target as globalThis.Node),
          ignoreMutation: () => true,
        };
      };
    },
  });
  return [
    StarterKit.configure({
      codeBlock: false,
      orderedList: false,
      heading: { levels: [1, 2, 3, 4] },
      link: {
        openOnClick: false,
        isAllowedUri: isAllowedContentHref,
        HTMLAttributes: { target: null, rel: null },
      },
    }),
    SavedCodeBlock,
    SavedOrderedList,
    SavedTaskList,
    SavedTaskItem,
    TableKit.configure({ table: { resizable: false } }),
    TextStyle,
    Color,
    BackgroundColor,
    BlockColors,
    TextAlign.configure({ types: ["heading", "paragraph"] }),
    HtmlBlock,
    ContentImage,
  ];
}
