import createDOMPurify from "dompurify";
import { JSDOM } from "jsdom";
import { isAllowedContentHref } from "@/features/rich-text/lib/content-links";
import {
  contentImageId,
  contentImageLimits,
  contentImagePath,
} from "@/features/rich-text/lib/content-images";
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
  kind: "element" | "attribute" | "style" | "link" | "image";
  name: string;
  /** Approximate location, e.g. `p[2]/a[1]` (1-based among same-named siblings). */
  path?: string;
  /**
   * Images only: `external` (src is not an upload of this site) or `unavailable` (no such
   * upload, or not one the caller may place here).
   */
  reason?: "external" | "unavailable";
};

/** An uploaded image's stored size; saving sets width and height from it. */
export type KnownImage = { width: number; height: number };

/**
 * How `<img>` is treated:
 * - `none`: removed (member biographies and other bodies without images);
 * - `known`: saving; only images in the map (ones the actor may place) are kept, and their
 *   width and height come from the map;
 * - `stored`: a body already saved through `known`; well-formed upload images are kept;
 * - `published`: as `stored`, with lazy loading for public pages.
 */
export type ImagePolicy =
  | "none"
  | "stored"
  | "published"
  | { known: ReadonlyMap<string, KnownImage> };
export type SanitizeOptions = { images?: ImagePolicy };

const imageAttributes = new Set(["src", "alt", "width", "height"]);
const maxStoredEdge = 20_000;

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

function sanitize(
  input: string,
  options: SanitizeOptions,
  report?: RichHtmlRemoval[],
): { html: string; text: string } {
  if (input.length > richTextLimits.bodyChars) throw new Error("Rich content too large");
  const images = options.images ?? "none";
  const note = (removal: RichHtmlRemoval) => {
    if (report && report.length < maxReportedRemovals)
      report.push(
        removal.path === undefined ? { kind: removal.kind, name: removal.name } : removal,
      );
  };
  const cleaned = purifier.sanitize(input, {
    ALLOWED_TAGS: richHtmlTagNames.filter((tag) => images !== "none" || tag !== "img"),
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
  // DOMPurify's allowlist is not per element: image attributes belong on <img> only.
  for (const element of container.querySelectorAll("[src], [alt], [width], [height]")) {
    if (element.tagName === "IMG") continue;
    for (const name of imageAttributes)
      if (element.hasAttribute(name)) {
        note({ kind: "attribute", name, path: pathOf(element, container) });
        element.removeAttribute(name);
      }
  }
  // Paths are taken before any image is removed, so they match the submitted markup.
  const located = Array.from(container.querySelectorAll("img"), (image) => ({
    image,
    path: pathOf(image, container),
  }));
  for (const { image, path } of located) {
    const src = image.getAttribute("src") ?? "";
    const id = contentImageId(src);
    let size: KnownImage | null = null;
    if (id && typeof images === "object") size = images.known.get(id) ?? null;
    else if (id) {
      const width = Number(image.getAttribute("width"));
      const height = Number(image.getAttribute("height"));
      const valid = (value: number) =>
        Number.isInteger(value) && value > 0 && value <= maxStoredEdge;
      size = valid(width) && valid(height) ? { width, height } : null;
    }
    if (!id || !size) {
      note({
        kind: "image",
        name: src.slice(0, 200),
        path,
        reason: id ? "unavailable" : "external",
      });
      image.remove();
      continue;
    }
    let alt = (image.getAttribute("alt") ?? "").replace(/\s+/g, " ").trim();
    if (Array.from(alt).length > contentImageLimits.altChars) {
      note({ kind: "attribute", name: "alt", path });
      alt = Array.from(alt).slice(0, contentImageLimits.altChars).join("");
    }
    for (const attribute of Array.from(image.attributes))
      if (!imageAttributes.has(attribute.name)) {
        note({ kind: "attribute", name: attribute.name, path });
        image.removeAttribute(attribute.name);
      }
    image.setAttribute("src", contentImagePath(id));
    if (alt) image.setAttribute("alt", alt);
    else image.removeAttribute("alt");
    image.setAttribute("width", String(size.width));
    image.setAttribute("height", String(size.height));
    if (images === "published") {
      image.setAttribute("loading", "lazy");
      image.setAttribute("decoding", "async");
    }
  }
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
  // An image counts as content: a body may be a single figure.
  if (
    (!text && !container.querySelector("img")) ||
    Array.from(text).length > richTextLimits.plainChars
  )
    throw new Error("Invalid rich content length");
  return { html: container.innerHTML, text };
}

/** Stored rich HTML: everything outside the policy is removed silently (the web editor's path). */
export function sanitizeRichHtml(
  input: string,
  options: SanitizeOptions = {},
): { html: string; text: string } {
  return sanitize(input, options);
}

/**
 * Sanitises like `sanitizeRichHtml` and also lists what was removed. The versioned API
 * rejects content with any removal, so a client never stores something it did not send.
 */
export function inspectRichHtml(
  input: string,
  options: SanitizeOptions = {},
): {
  html: string;
  text: string;
  removed: RichHtmlRemoval[];
} {
  const removed: RichHtmlRemoval[] = [];
  return { ...sanitize(input, options, removed), removed };
}

/** Images in a stored body without alternative text, in document order (publishing needs none). */
export function imagesMissingAlt(html: string): { id: string; position: number }[] {
  const container = document.createElement("div");
  container.innerHTML = html;
  return [...container.querySelectorAll("img")].flatMap((image, index) => {
    const id = contentImageId(image.getAttribute("src"));
    return id && !(image.getAttribute("alt") ?? "").trim() ? [{ id, position: index + 1 }] : [];
  });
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

/**
 * Image ids this stored (already sanitised) HTML displays. Only `<img>` elements count: text
 * and links that merely contain `/media/content/<id>` never make an image used, so nobody can
 * gain access to an upload by mentioning its address.
 */
export function contentImageIdsInStoredHtml(...bodies: (string | null | undefined)[]): string[] {
  const ids = new Set<string>();
  for (const body of bodies) {
    if (!body) continue;
    const container = document.createElement("div");
    container.innerHTML = body;
    for (const image of container.querySelectorAll("img")) {
      const id = contentImageId(image.getAttribute("src"));
      if (id) ids.add(id);
    }
  }
  return [...ids];
}
