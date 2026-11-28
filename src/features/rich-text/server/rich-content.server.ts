import createDOMPurify from "dompurify";
import { JSDOM } from "jsdom";
import { isAllowedContentHref } from "@/features/rich-text/lib/content-links";
import {
  richHtmlAttributes,
  richHtmlForbiddenTags,
  richHtmlInputTypes,
  richHtmlTagNames,
  richTextLimits,
  safeStyleColor,
  textAlignValues,
} from "@/features/rich-text/lib/rich-html-policy";

const document = new JSDOM("").window.document;
const purifier = createDOMPurify(document.defaultView!);

/** What sanitising took out; reported only to API callers, which must send clean content. */
export type RichHtmlRemoval = {
  kind: "element" | "attribute" | "style" | "link";
  name: string;
  /** Approximate location, e.g. `p[2]/a[1]` (1-based among same-named siblings). */
  path?: string;
};

/** Upper bound on reported removals; the content is rejected either way. */
const maxReportedRemovals = 200;

function pathOf(node: Node | null | undefined, root?: Node): string | undefined {
  const segments: string[] = [];
  let current = node;
  while (current && current !== root && current.nodeType === 1 && current.nodeName !== "BODY") {
    const name = current.nodeName.toLowerCase();
    let index = 1;
    for (let sibling = current.previousSibling; sibling; sibling = sibling.previousSibling)
      if (sibling.nodeName === current.nodeName) index++;
    segments.unshift(`${name}[${index}]`);
    current = current.parentNode;
  }
  return segments.length ? segments.join("/") : undefined;
}

function sanitize(input: string, report?: RichHtmlRemoval[]): { html: string; text: string } {
  if (input.length > richTextLimits.bodyChars) throw new Error("Rich content too large");
  const note = (removal: RichHtmlRemoval) => {
    if (report && report.length < maxReportedRemovals)
      report.push(
        removal.path === undefined ? { kind: removal.kind, name: removal.name } : removal,
      );
  };
  const cleaned = purifier.sanitize(input, {
    ALLOWED_TAGS: [...richHtmlTagNames],
    ALLOWED_ATTR: richHtmlAttributes,
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: [...richHtmlForbiddenTags],
  });
  if (report)
    for (const removed of purifier.removed) {
      if ("element" in removed) {
        // DOMPurify always lists the <body> wrapper it parsed the fragment into.
        if (removed.element.nodeName === "BODY") continue;
        note({ kind: "element", name: removed.element.nodeName.toLowerCase() });
      } else if (removed.attribute) {
        note({
          kind: "attribute",
          name: removed.attribute.name,
          path: pathOf(removed.from),
        });
      }
    }
  const container = document.createElement("div");
  container.innerHTML = cleaned;
  for (const element of container.querySelectorAll<HTMLElement>("[style]")) {
    const declared = (element.getAttribute("style") ?? "")
      .split(";")
      .map((declaration) => declaration.split(":")[0]?.trim().toLowerCase())
      .filter(Boolean);
    const color = element.style.color;
    const background = element.style.backgroundColor;
    const align = element.style.textAlign;
    element.removeAttribute("style");
    // Keep text formatting only; no layout, URLs, positioning or custom properties.
    const kept = new Set<string>();
    if (safeStyleColor.test(color)) {
      element.style.color = color;
      kept.add("color");
    }
    if (safeStyleColor.test(background)) {
      element.style.backgroundColor = background;
      kept.add("background-color");
    }
    if ((textAlignValues as readonly string[]).includes(align)) {
      element.style.textAlign = align;
      kept.add("text-align");
    }
    for (const name of declared)
      if (!kept.has(name)) note({ kind: "style", name, path: pathOf(element, container) });
  }
  for (const input of container.querySelectorAll("input")) {
    if (!(richHtmlInputTypes as readonly string[]).includes(input.type)) {
      note({ kind: "element", name: "input", path: pathOf(input, container) });
      input.remove();
    } else input.disabled = true;
  }
  // Never retain arbitrary classes from pasted HTML.
  for (const element of container.querySelectorAll("[class]")) element.removeAttribute("class");
  for (const link of container.querySelectorAll("a[href]")) {
    const href = link.getAttribute("href") ?? "";
    if (!isAllowedContentHref(href)) {
      note({ kind: "link", name: href.slice(0, 200), path: pathOf(link, container) });
      link.removeAttribute("href");
    }
  }
  const textContainer = container.cloneNode(true) as HTMLElement;
  for (const block of textContainer.querySelectorAll("p,h1,h2,h3,h4,li,blockquote,pre,td,th")) {
    block.after(document.createTextNode(" "));
  }
  const text = (textContainer.textContent ?? "").replace(/\s+/g, " ").trim();
  if (!text || Array.from(text).length > richTextLimits.plainChars)
    throw new Error("Invalid rich content length");
  return { html: container.innerHTML, text };
}

/** Stored rich HTML: everything outside the policy is removed silently (the web editor's path). */
export function sanitizeRichHtml(input: string): { html: string; text: string } {
  return sanitize(input);
}

/**
 * Sanitises like `sanitizeRichHtml` and also lists what was removed. The versioned API
 * rejects content with any removal, so a client never stores something it did not send.
 */
export function inspectRichHtml(input: string): {
  html: string;
  text: string;
  removed: RichHtmlRemoval[];
} {
  const removed: RichHtmlRemoval[] = [];
  return { ...sanitize(input, removed), removed };
}

export type OutlineEntry = { id: string; text: string; level: 2 | 3 };

/**
 * Gives sanitised headings stable anchors (`section-1`, …) and returns the outline. Runs after
 * sanitising, so ids come only from this function, never from author input.
 */
export function anchorHeadings(html: string): { html: string; outline: OutlineEntry[] } {
  const container = document.createElement("div");
  container.innerHTML = html;
  const outline: OutlineEntry[] = [];
  let index = 0;
  for (const heading of container.querySelectorAll("h1, h2, h3")) {
    const text = heading.textContent?.replace(/\s+/g, " ").trim() ?? "";
    if (!text) continue;
    index += 1;
    const id = `section-${index}`;
    heading.setAttribute("id", id);
    // h1 inside a post body acts as a top-level section under the page title.
    outline.push({
      id,
      text: Array.from(text).slice(0, 120).join(""),
      level: heading.tagName === "H3" ? 3 : 2,
    });
  }
  return { html: container.innerHTML, outline };
}
