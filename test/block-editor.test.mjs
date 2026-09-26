import assert from "node:assert/strict";
import { after, test } from "node:test";
import { JSDOM } from "jsdom";
import createDOMPurify from "dompurify";
import { sanitizeRichHtml } from "../src/rich-content.server.ts";

// Run: mise exec -- node --import tsx --test test/block-editor.test.mjs
const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "https://example.org",
  pretendToBeVisual: true,
});
const globals = [
  "window",
  "document",
  "navigator",
  "HTMLElement",
  "Element",
  "Node",
  "DocumentFragment",
  "DOMParser",
  "MutationObserver",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
];
const previous = new Map(
  globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
);
for (const name of globals)
  Object.defineProperty(globalThis, name, { configurable: true, value: dom.window[name] });
after(() => {
  dom.window.close();
  for (const [name, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete globalThis[name];
  }
});

const { BlockNoteEditor, BlockNoteSchema, defaultBlockSpecs, createCodeBlockSpec, COLORS_DEFAULT } =
  await import("@blocknote/core");
const { codeBlockOptions } = await import("@blocknote/code-block");
const purifier = createDOMPurify(dom.window);
// Match the production text-only schema, including its configured code block.
const { image, video, audio, file, ...textBlocks } = defaultBlockSpecs;
const schema = BlockNoteSchema.create({
  blockSpecs: { ...textBlocks, codeBlock: createCodeBlockSpec(codeBlockOptions) },
});
const text = (value, styles = {}) => ({ type: "text", text: value, styles });
const cases = {
  "paragraph, bold and links": [
    {
      type: "paragraph",
      content: [
        text("研究 & <evidence> "),
        text("重要結果", { bold: true }),
        text(" "),
        {
          type: "link",
          href: "https://example.org/paper?q=1&lang=zh",
          content: [text("論文", { bold: true })],
        },
        text(" "),
        { type: "link", href: "/publications", content: [text("所有成果")] },
      ],
    },
  ],
  "heading levels": [1, 2, 3].map((level) => ({
    type: "heading",
    props: { level },
    content: `Heading ${level}`,
  })),
  "nested bullet and numbered lists": [
    {
      type: "bulletListItem",
      content: "First bullet",
      children: [{ type: "bulletListItem", content: "Nested bullet" }],
    },
    { type: "bulletListItem", content: "Second bullet" },
    { type: "numberedListItem", content: "First step" },
    { type: "numberedListItem", content: "Second step" },
  ],
  "table cells and inline formatting": [
    {
      type: "table",
      content: {
        type: "tableContent",
        rows: [
          { cells: [[text("Method", { bold: true })], [text("Result")]] },
          { cells: [[text("Baseline")], [text("A & B < C")]] },
        ],
      },
    },
  ],
  "code language, whitespace and literal HTML": [
    {
      type: "codeBlock",
      props: { language: "python" },
      content: 'html = "<script>alert(1)</script>"\nif html:\n  print(html)\n',
    },
  ],
  "checked and unchecked checklist items": [
    { type: "checkListItem", props: { checked: true }, content: "Completed task" },
    { type: "checkListItem", props: { checked: false }, content: "Pending task" },
  ],
  "inline emphasis and named colors": [
    {
      type: "paragraph",
      content: [
        text("Italic", { italic: true }),
        text("Underline", { underline: true }),
        text("Deleted", { strike: true }),
        text("Inline code", { code: true }),
        text("Red text", { textColor: "red" }),
        text("Yellow background", { backgroundColor: "yellow" }),
        text("Combined", { bold: true, textColor: "blue", backgroundColor: "green" }),
      ],
    },
  ],
  "block colors and alignment": [
    {
      type: "paragraph",
      props: { textColor: "red", backgroundColor: "yellow", textAlignment: "center" },
      content: "Colored, centered paragraph",
    },
  ],
  "nested toggle list": [
    {
      type: "toggleListItem",
      content: "Outer summary",
      children: [
        { type: "paragraph", content: "Visible child content" },
        {
          type: "toggleListItem",
          content: "Inner summary",
          children: [{ type: "paragraph", content: "Nested details" }],
        },
      ],
    },
  ],
  "toggle heading": [
    {
      type: "heading",
      props: { level: 2, isToggleable: true },
      content: "Research details",
      children: [{ type: "paragraph", content: "Supporting evidence" }],
    },
  ],
};

// IDs are incidental; presets and equivalent CSS RGB values have the same color semantics.
function semantic(blocks) {
  return JSON.parse(
    JSON.stringify(blocks, (key, value) => {
      if (key === "id") return undefined;
      if ((key === "textColor" || key === "backgroundColor") && value !== "default") {
        const paletteKey = key === "textColor" ? "text" : "background";
        const probe = dom.window.document.createElement("span");
        probe.style.color = COLORS_DEFAULT[value]?.[paletteKey] ?? value;
        assert.ok(probe.style.color, `valid color: ${value}`);
        return probe.style.color;
      }
      return value;
    }),
  );
}

for (const [name, initialContent] of Object.entries(cases)) {
  test(`blocksToHTMLLossy save/reopen preserves ${name}`, () => {
    const writer = BlockNoteEditor.create({ schema, initialContent });
    const reader = BlockNoteEditor.create({ schema });
    try {
      const expected = semantic(writer.document);
      const exportedHtml = writer.blocksToHTMLLossy();
      const saved = sanitizeRichHtml(exportedHtml);
      assert.ok(saved.text.length > 0);
      assert.doesNotMatch(saved.html, /<script\b|\bonclick=/i);
      assert.deepEqual(
        semantic(reader.tryParseHTMLToBlocks(purifier.sanitize(exportedHtml))),
        expected,
        "export/browser-parser baseline before server sanitization",
      );
      // Production also applies browser DOMPurify immediately before parsing.
      const parsed = reader.tryParseHTMLToBlocks(purifier.sanitize(saved.html));
      reader.replaceBlocks(reader.document, parsed);
      assert.deepEqual(semantic(reader.document), expected, "first save/reopen");
      const secondSave = sanitizeRichHtml(reader.blocksToHTMLLossy());
      const reparsed = reader.tryParseHTMLToBlocks(purifier.sanitize(secondSave.html));
      reader.replaceBlocks(reader.document, reparsed);
      assert.deepEqual(semantic(reader.document), expected, "second save/reopen");
      assert.equal(secondSave.text, saved.text, "search/preview text stays stable");
    } finally {
      writer.unmount();
      reader.unmount();
    }
  });
}

test(`blocksToHTMLLossy code HTML contains only authored text, without language-picker chrome`, () => {
  const initialContent = cases["code language, whitespace and literal HTML"];
  const editor = BlockNoteEditor.create({ schema, initialContent });
  try {
    const exported = editor.blocksToHTMLLossy();
    const container = dom.window.document.createElement("div");
    container.innerHTML = exported;
    const saved = sanitizeRichHtml(exported);
    assert.equal(
      saved.text,
      initialContent[0].content.replace(/\s+/g, " ").trim(),
      "stored/public text contains only authored code",
    );
    assert.equal(
      container.textContent,
      initialContent[0].content,
      "raw export contains only authored code",
    );
  } finally {
    editor.unmount();
  }
});

test("sanitizer keeps inert checked/unchecked checkboxes and rejects other input types", () => {
  const unsafeTypes = [
    "password",
    "text",
    "hidden",
    "file",
    "image",
    "submit",
    "button",
    "radio",
    "email",
    "number",
    "unknown",
  ];
  const html = `<p>Checklist</p>
    <input type="checkbox" checked name="secret" value="private" formaction="https://evil.example" autofocus onclick="alert(1)" onfocus="alert(1)" class="untrusted">
    <input type="checkbox">
    <input>
    ${unsafeTypes.map((type) => `<input type="${type}" name="secret" value="private" src="https://evil.example" onerror="alert(1)">`).join("")}
    <script>alert(1)</script><a href="javascript:alert(1)">unsafe link</a>`;
  const saved = sanitizeRichHtml(html);
  const container = dom.window.document.createElement("div");
  container.innerHTML = saved.html;
  const inputs = [...container.querySelectorAll("input")];
  assert.equal(inputs.length, 2, "only the two checkbox inputs survive");
  assert.deepEqual(
    inputs.map((input) => input.checked),
    [true, false],
  );
  for (const input of inputs) {
    assert.equal(input.type, "checkbox");
    assert.equal(input.disabled, true, "public checkboxes cannot be edited");
    assert.ok(
      [...input.attributes].every(({ name }) => ["type", "checked", "disabled"].includes(name)),
      "no extra input attributes survive",
    );
  }
  assert.doesNotMatch(
    saved.html,
    /javascript:|<script|onerror|onclick|onfocus|autofocus|formaction|untrusted|evil\.example|private|secret/i,
  );
  const again = sanitizeRichHtml(saved.html);
  assert.equal(again.html, saved.html, "checkbox normalization is idempotent");
});

test("sanitizer retains safe text styles but removes layout, URL and event payloads", () => {
  const { html } = sanitizeRichHtml(
    '<p style="color:red;background-color:rgb(255, 255, 0);text-align:center;position:fixed;inset:0;background-image:url(https://evil.example/pixel);--payload:url(https://evil.example)">Styled text</p><details ontoggle="alert(1)"><summary>Summary</summary><p>Details</p></details>',
  );
  const container = dom.window.document.createElement("div");
  container.innerHTML = html;
  const paragraph = container.querySelector("p");
  assert.equal(paragraph.style.color, "red");
  assert.equal(paragraph.style.backgroundColor, "rgb(255, 255, 0)");
  assert.equal(paragraph.style.textAlign, "center");
  assert.equal(paragraph.style.position, "");
  assert.equal(paragraph.style.inset, "");
  assert.equal(paragraph.style.backgroundImage, "");
  assert.equal(paragraph.style.getPropertyValue("--payload"), "");
  assert.equal(container.querySelector("details > summary")?.textContent, "Summary");
  assert.doesNotMatch(html, /ontoggle|evil\.example|url\(/i);
});
