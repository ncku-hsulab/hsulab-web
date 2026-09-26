import createDOMPurify from "dompurify";
import { JSDOM } from "jsdom";
import { isAllowedContentHref } from "./content-links";

const document = new JSDOM("").window.document;
const purifier = createDOMPurify(document.defaultView!);

const tags = [
  "p",
  "br",
  "h2",
  "h1",
  "h3",
  "h4",
  "strong",
  "em",
  "u",
  "s",
  "blockquote",
  "ul",
  "ol",
  "li",
  "pre",
  "code",
  "hr",
  "a",
  "div",
  "span",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "del",
  "input",
  "details",
  "summary",
];

export function sanitizeRichHtml(input: string): { html: string; text: string } {
  if (input.length > 80_000) throw new Error("Rich content too large");
  const cleaned = purifier.sanitize(input, {
    ALLOWED_TAGS: tags,
    ALLOWED_ATTR: [
      "href",
      "class",
      "style",
      "type",
      "checked",
      "disabled",
      "colspan",
      "rowspan",
      "data-content-type",
      "data-node-type",
      "data-id",
      "data-level",
      "data-language",
      "data-checked",
      "data-text-alignment",
      "data-background-color",
      "data-text-color",
      "data-type",
      "data-html-block",
      "data-editable",
      "data-start",
      "data-index",
    ],
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: [
      "script",
      "style",
      "iframe",
      "object",
      "embed",
      "form",
      "svg",
      "math",
      "template",
    ],
  });
  const container = document.createElement("div");
  container.innerHTML = cleaned;
  for (const element of container.querySelectorAll<HTMLElement>("[style]")) {
    const color = element.style.color;
    const background = element.style.backgroundColor;
    const align = element.style.textAlign;
    element.removeAttribute("style");
    // Keep text formatting only; no layout, URLs, positioning or custom properties.
    const safeColor = /^(?:#[\da-f]{3,8}|[a-z]+|rgba?\([\d.,%\s]+\))$/i;
    if (safeColor.test(color)) element.style.color = color;
    if (safeColor.test(background)) element.style.backgroundColor = background;
    if (["left", "center", "right", "justify"].includes(align)) element.style.textAlign = align;
  }
  for (const input of container.querySelectorAll("input")) {
    if (input.type !== "checkbox") input.remove();
    else input.disabled = true;
  }
  // BlockNote's HTML parser selects this marker to find a block's content.
  // Never retain arbitrary classes from pasted HTML.
  for (const element of container.querySelectorAll("[class]")) {
    if (element.classList.contains("bn-inline-content")) {
      element.setAttribute("class", "bn-inline-content");
    } else element.removeAttribute("class");
  }
  for (const link of container.querySelectorAll("a[href]")) {
    if (!isAllowedContentHref(link.getAttribute("href") ?? "")) link.removeAttribute("href");
  }
  const textContainer = container.cloneNode(true) as HTMLElement;
  for (const block of textContainer.querySelectorAll("p,h1,h2,h3,h4,li,blockquote,pre,td,th")) {
    block.after(document.createTextNode(" "));
  }
  const text = (textContainer.textContent ?? "").replace(/\s+/g, " ").trim();
  if (!text || Array.from(text).length > 20_000) throw new Error("Invalid rich content length");
  return { html: container.innerHTML, text };
}
