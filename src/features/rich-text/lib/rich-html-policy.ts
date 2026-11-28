/**
 * The stored rich-text HTML policy: the single source for the server sanitiser
 * (`rich-content.server.ts`) and for the published machine-readable schema
 * (`GET /api/v1/rich-text/schema`). Change the rules here, never in one consumer only.
 */

type TagRule = { attributes: readonly string[]; notes: string };

/**
 * Allowed elements. `attributes` names what each element uses; the sanitiser accepts every
 * attribute in `richHtmlAttributes` on any allowed element, so a client that keeps to the
 * per-tag lists is stricter than the server, never looser.
 */
export const richHtmlTags = {
  p: { attributes: [], notes: "Paragraph." },
  br: { attributes: [], notes: "Line break." },
  h1: { attributes: [], notes: "Top-level section inside a body (the page title is separate)." },
  h2: { attributes: [], notes: "Section heading; receives a generated anchor when published." },
  h3: { attributes: [], notes: "Subsection heading; receives a generated anchor when published." },
  h4: { attributes: [], notes: "Minor heading; not part of the outline." },
  strong: { attributes: [], notes: "Bold. Use instead of <b>, which is removed." },
  em: { attributes: [], notes: "Italic. Use instead of <i>, which is removed." },
  u: { attributes: [], notes: "Underline." },
  s: { attributes: [], notes: "Strikethrough." },
  del: { attributes: [], notes: "Strikethrough (deleted text)." },
  blockquote: { attributes: [], notes: "Quotation block." },
  ul: { attributes: ["data-type"], notes: 'Bullet list; data-type="taskList" for a checklist.' },
  ol: { attributes: ["data-start"], notes: "Numbered list; data-start sets the first number." },
  li: {
    attributes: ["data-type", "data-checked"],
    notes: 'List item; data-type="taskItem" with data-checked="true|false" inside a taskList.',
  },
  pre: { attributes: [], notes: "Code block; wrap the text in a single <code>." },
  code: { attributes: ["data-language"], notes: "Inline code, or the code of a <pre> block." },
  hr: { attributes: [], notes: "Horizontal rule." },
  a: { attributes: ["href"], notes: "Link; href must follow the link rules." },
  img: {
    attributes: ["src", "alt", "width", "height"],
    notes:
      "Uploaded image only; src, alt, width and height must follow the image rules (no other attributes).",
  },
  div: {
    attributes: ["data-html-block"],
    notes: 'Generic block; data-html-block="true" marks a safe HTML block.',
  },
  span: { attributes: [], notes: "Inline text styling (color, background-color)." },
  table: { attributes: [], notes: "Table." },
  thead: { attributes: [], notes: "Table head." },
  tbody: { attributes: [], notes: "Table body." },
  tr: { attributes: [], notes: "Table row." },
  th: { attributes: ["colspan", "rowspan"], notes: "Header cell." },
  td: { attributes: ["colspan", "rowspan"], notes: "Data cell." },
  input: {
    attributes: ["type", "checked", "disabled"],
    notes: "Checklist box only: type must be in inputTypes; it is always made disabled.",
  },
  details: { attributes: [], notes: "Disclosure block (inside a safe HTML block)." },
  summary: { attributes: [], notes: "Disclosure label." },
} as const satisfies Record<string, TagRule>;

/** Attributes accepted on any allowed element, in addition to its own. */
export const richHtmlGlobalAttributes = [
  "style",
  "data-text-alignment",
  "data-text-color",
  "data-background-color",
  "data-type",
  "data-id",
  "data-level",
  "data-index",
  "data-editable",
] as const;

export const richHtmlTagNames = Object.keys(richHtmlTags) as (keyof typeof richHtmlTags)[];

/** Every attribute the sanitiser keeps (DOMPurify's allowlist is not per element). */
export const richHtmlAttributes = [
  ...new Set([
    ...Object.values(richHtmlTags).flatMap((rule): readonly string[] => rule.attributes),
    ...richHtmlGlobalAttributes,
  ]),
];

/** Removed together with their content. */
export const richHtmlForbiddenTags = [
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "form",
  "svg",
  "math",
  "template",
] as const;

/** Inline style is text formatting only: no layout, URLs, positioning or custom properties. */
export const richHtmlStyleProperties = {
  color: "A hex color (#rgb to #rrggbbaa), a color keyword, or rgb()/rgba() with numbers.",
  "background-color": "Same values as color.",
  "text-align": "left, center, right or justify.",
} as const;
export const safeStyleColor = /^(?:#[\da-f]{3,8}|[a-z]+|rgba?\([\d.,%\s]+\))$/i;
export const textAlignValues = ["left", "center", "right", "justify"] as const;

export const richHtmlInputTypes = ["checkbox"] as const;

/** Absolute link protocols; root-relative paths and fragments are also allowed. */
export const contentLinkProtocols = ["https:", "http:", "mailto:", "tel:"] as const;

/** Images in bodies are uploads served by this site; see `contentImageSrcPattern`. */
export const richHtmlImageRules = {
  upload:
    "POST /api/v1/media (multipart/form-data, field file) returns { id, url, width, height }.",
  src: "Exactly the url an upload returned (/media/content/<id>). External, data: and other URLs are refused.",
  permission:
    "An image may be placed by its uploader, by anyone who may edit an item already using it, or anywhere once a published item uses it; editors and administrators may place any image.",
  alt: "Alternative text. Optional while saving a draft; publishing is refused (alt_required) while any image has empty alt.",
  dimensions:
    "width and height are set from the stored image on save; omit them or send the values the upload returned.",
  rendering:
    "Published pages add loading=lazy and decoding=async; an image is visible to visitors only while a public item uses it.",
} as const;

export const richTextLimits = {
  /** Characters of submitted HTML (or plain text before trimming). */
  bodyChars: 80_000,
  /** Characters of readable text after sanitising (and of a PLAIN body). */
  plainChars: 20_000,
} as const;

export const bodyFormats = ["PLAIN", "RICH_HTML"] as const;
