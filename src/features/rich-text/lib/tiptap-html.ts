import createDOMPurify from "dompurify";
import { isAllowedContentHref } from "./content-links";
import { contentImageId, contentImagePath } from "./content-images";

/** A rejected HTML input, with a message written for the editor (shown as is). */
export class HtmlInputError extends Error {}

// Client-side preview boundary. The server independently sanitizes every save.
export function sanitizeEditorHtml(input: string): string {
  if (input.length > 80_000) throw new HtmlInputError("HTML 不可超過 80,000 字元。");
  const purifier = createDOMPurify(window);
  const clean = purifier.sanitize(input, {
    ALLOWED_TAGS: [
      "p",
      "br",
      "h1",
      "h2",
      "h3",
      "h4",
      "strong",
      "b",
      "em",
      "i",
      "u",
      "s",
      "del",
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
      "input",
      "details",
      "summary",
      "img",
    ],
    ALLOWED_ATTR: [
      "href",
      "src",
      "alt",
      "width",
      "height",
      "style",
      "class",
      "colspan",
      "rowspan",
      "start",
      "type",
      "checked",
      "disabled",
      "data-type",
      "data-checked",
      "data-start",
      "data-language",
      "data-html-block",
      "data-text-color",
      "data-background-color",
      "data-text-alignment",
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
  container.innerHTML = clean;
  for (const element of container.querySelectorAll("b, i")) {
    const replacement = document.createElement(element.tagName === "B" ? "strong" : "em");
    for (const attribute of element.attributes)
      replacement.setAttribute(attribute.name, attribute.value);
    replacement.append(...element.childNodes);
    element.replaceWith(replacement);
  }
  for (const element of container.querySelectorAll<HTMLElement>("[style]")) {
    const { color, backgroundColor, textAlign } = element.style;
    element.removeAttribute("style");
    const safeColor = /^(?:#[\da-f]{3,8}|[a-z]+|rgba?\([\d.,%\s]+\))$/i;
    if (safeColor.test(color)) element.style.color = color;
    if (safeColor.test(backgroundColor)) element.style.backgroundColor = backgroundColor;
    if (["left", "center", "right", "justify"].includes(textAlign))
      element.style.textAlign = textAlign;
  }
  for (const element of container.querySelectorAll("[class]")) {
    const language = [...element.classList].find((value) =>
      /^language-[a-z0-9_+-]{1,40}$/i.test(value),
    );
    if (element.tagName === "CODE" && language && !element.hasAttribute("data-language"))
      element.setAttribute("data-language", language.slice(9));
    element.removeAttribute("class");
  }
  // Uploaded images only; external, data: and other sources are dropped.
  for (const image of container.querySelectorAll("img")) {
    const id = contentImageId(image.getAttribute("src"));
    if (!id) image.remove();
    else image.setAttribute("src", contentImagePath(id));
  }
  for (const element of container.querySelectorAll("[src]:not(img), [alt]:not(img)")) {
    element.removeAttribute("src");
    element.removeAttribute("alt");
  }
  for (const link of container.querySelectorAll("a[href]"))
    if (!isAllowedContentHref(link.getAttribute("href") ?? "")) link.removeAttribute("href");
  for (const input of container.querySelectorAll("input")) {
    if (input.type !== "checkbox") input.remove();
    else {
      const checked = input.checked;
      while (input.attributes.length) input.removeAttribute(input.attributes[0].name);
      input.type = "checkbox";
      input.disabled = true;
      if (checked) input.setAttribute("checked", "");
    }
  }
  return container.innerHTML;
}

export function htmlBlockElement(html: string): HTMLDivElement {
  const element = document.createElement("div");
  element.setAttribute("data-html-block", "true");
  element.innerHTML = sanitizeEditorHtml(html);
  return element;
}

export function prepareEditorHtml(html: string): string {
  return sanitizeEditorHtml(html);
}
