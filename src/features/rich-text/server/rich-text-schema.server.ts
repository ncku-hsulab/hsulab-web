import { createHash } from "node:crypto";
import { getSchema } from "@tiptap/core";
import { createEditorExtensions } from "@/features/rich-text/lib/tiptap-extensions";
import {
  contentImageLimits,
  contentImageSrcPattern,
} from "@/features/rich-text/lib/content-images";
import {
  bodyFormats,
  contentLinkProtocols,
  richHtmlGlobalAttributes,
  richHtmlImageRules,
  richHtmlInputTypes,
  richHtmlStyleProperties,
  richHtmlTags,
  richTextLimits,
  safeStyleColor,
  textAlignValues,
} from "@/features/rich-text/lib/rich-html-policy";

/**
 * The machine-readable allowlist for stored rich text, built from the constants the sanitiser
 * itself uses and the editor's Tiptap schema. `version` is a digest of the rest, so any rule
 * change publishes a new version without a manual bump.
 */
function buildSchema() {
  const editor = getSchema(createEditorExtensions());
  const rules = {
    formats: [...bodyFormats],
    tags: Object.fromEntries(
      Object.entries(richHtmlTags).map(([name, rule]) => [
        name,
        { attributes: [...rule.attributes], notes: rule.notes },
      ]),
    ),
    globalAttributes: [...richHtmlGlobalAttributes],
    styleProperties: {
      color: {
        pattern: safeStyleColor.source,
        flags: safeStyleColor.flags,
        notes: richHtmlStyleProperties.color,
      },
      "background-color": {
        pattern: safeStyleColor.source,
        flags: safeStyleColor.flags,
        notes: richHtmlStyleProperties["background-color"],
      },
      "text-align": {
        values: [...textAlignValues],
        notes: richHtmlStyleProperties["text-align"],
      },
    },
    link: {
      protocols: [...contentLinkProtocols],
      relative: true,
      fragment: true,
      notes:
        "Relative links are root-relative (one leading '/', never '//'). Fragments start with '#'. Backslashes, whitespace and control characters are refused anywhere in href.",
    },
    inputTypes: [...richHtmlInputTypes],
    images: {
      srcPattern: contentImageSrcPattern.source,
      upload: {
        path: "/api/v1/media",
        field: "file",
        maxBytes: contentImageLimits.maxBytes,
        maxEdge: contentImageLimits.maxEdge,
        formats: ["jpeg", "png", "webp", "gif", "heic", "avif"],
      },
      altChars: contentImageLimits.altChars,
      altRequiredToPublish: true,
      notes: { ...richHtmlImageRules },
    },
    limits: { ...richTextLimits },
    tiptap: {
      nodes: Object.keys(editor.nodes).sort(),
      marks: Object.keys(editor.marks).sort(),
    },
  };
  const version = createHash("sha256").update(JSON.stringify(rules)).digest("hex").slice(0, 16);
  return { version, ...rules };
}

export type RichTextSchema = ReturnType<typeof buildSchema>;
let built: RichTextSchema | undefined;

export function richTextSchema(): RichTextSchema {
  built ??= buildSchema();
  return built;
}
