import assert from "node:assert/strict";
import { after, test } from "node:test";
import { JSDOM } from "jsdom";
import { sanitizeRichHtml } from "../src/features/rich-text/server/rich-content.server.ts";

// Run: mise exec -- node --import tsx --test test/tiptap-editor.test.mjs
const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "https://example.org",
  pretendToBeVisual: true,
});
const globals = [
  "window",
  "document",
  "navigator",
  "HTMLElement",
  "SVGElement",
  "HTMLInputElement",
  "HTMLTextAreaElement",
  "KeyboardEvent",
  "MouseEvent",
  "CustomEvent",
  "Event",
  "Element",
  "Node",
  "DocumentFragment",
  "DOMParser",
  "Window",
  "Document",
  "Range",
  "Selection",
  "Text",
  "MutationObserver",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
];
const previous = new Map(
  globals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
);
const editors = [];
for (const key of globals)
  Object.defineProperty(globalThis, key, {
    configurable: true,
    value:
      typeof dom.window[key] === "function" &&
      ["getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame"].includes(key)
        ? dom.window[key].bind(dom.window)
        : dom.window[key],
  });
after(() => {
  editors.forEach((editor) => editor.destroy());
  dom.window.close();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete globalThis[key];
  }
});
const { Editor } = await import("@tiptap/core");
const { createEditorExtensions } =
  await import("../src/features/rich-text/lib/tiptap-extensions.ts");
const { prepareEditorHtml, sanitizeEditorHtml } =
  await import("../src/features/rich-text/lib/tiptap-html.ts");
const { attachBlockReorder } =
  await import("../src/features/rich-text/lib/editor-block-reorder.ts");
function create(html) {
  const editor = new Editor({
    extensions: createEditorExtensions(),
    content: prepareEditorHtml(html),
  });
  editors.push(editor);
  return editor;
}

function pointer(type, init) {
  const event = new window.MouseEvent(type, { bubbles: true, cancelable: true, ...init });
  Object.defineProperty(event, "pointerId", { value: 1 });
  Object.defineProperty(event, "pointerType", { value: init.pointerType ?? "mouse" });
  return event;
}

test("block reordering waits for Tiptap to mount, lifts past the slop and moves on drop", async () => {
  const editor = new Editor({
    element: null,
    extensions: createEditorExtensions(),
    content: "<p>First</p><p>Second</p>",
  });
  editors.push(editor);
  const reorder = attachBlockReorder(editor);
  const element = document.createElement("div");
  document.body.append(element);

  editor.mount(element);
  await new Promise((resolve) => setTimeout(resolve, 5));
  let taps = 0;
  reorder.begin(pointer("pointerdown", { clientX: 0, clientY: 0, button: 0 }), 0, () => taps++);
  window.dispatchEvent(pointer("pointermove", { clientX: 1, clientY: 2 }));
  assert.equal(editor.view.dom.classList.contains("is-reordering"), false, "still inside slop");
  window.dispatchEvent(pointer("pointermove", { clientX: 1, clientY: 40 }));
  assert.equal(editor.view.dom.classList.contains("is-reordering"), true);
  assert.equal(document.querySelectorAll(".editor-drag-ghost").length, 1);
  window.dispatchEvent(pointer("pointerup", { clientX: 1, clientY: 40 }));
  assert.equal(editor.view.dom.classList.contains("is-reordering"), false);
  assert.equal(editor.getHTML(), "<p>Second</p><p>First</p>");
  assert.equal(taps, 0);

  // A press without movement is a tap (opens the block menu) and changes nothing.
  reorder.begin(pointer("pointerdown", { clientX: 0, clientY: 0, button: 0 }), 0, () => taps++);
  window.dispatchEvent(pointer("pointerup", { clientX: 0, clientY: 0 }));
  assert.equal(taps, 1);
  assert.equal(editor.getHTML(), "<p>Second</p><p>First</p>");
  reorder.destroy();
  element.remove();
});

test("native blocks, table, code language, colors and checklist survive two server save/reopen cycles", () => {
  const initial =
    '<h2>Research</h2><p style="color:rgb(224,62,62);background-color:rgb(251,243,219);text-align:center"><strong>Bold</strong> <em>Italic</em> <u>Underline</u> <s>Strike</s> <code>inline()</code> <a href="/papers">Papers</a><span style="color:blue;background-color:yellow">Color</span></p><ul><li><p>Outer</p><ul><li><p>Inner</p></li></ul></li></ul><ol data-start="3"><li><p>Third</p></li></ol><ul><li><input type="checkbox" checked disabled><p>Done</p></li><li><input type="checkbox" disabled><p>Pending</p></li></ul><table><tbody><tr><th colspan="2"><p>Heading</p></th></tr><tr><td><p>A</p></td><td><p>B</p></td></tr></tbody></table><pre><code data-language="python">if a &lt; b:\n  print("&lt;script&gt;")\n</code></pre>';
  const editor = create(initial + "<p>End</p>");
  const expected = editor.getJSON();
  assert.deepEqual(
    expected.content.map((node) => node.type).filter((type) => type !== "paragraph"),
    ["heading", "bulletList", "orderedList", "taskList", "table", "codeBlock"],
  );
  const paragraph = expected.content.find((node) => node.type === "paragraph");
  assert.equal(paragraph.attrs.textColor, "rgb(224, 62, 62)");
  assert.equal(paragraph.attrs.backgroundColor, "rgb(251, 243, 219)");
  assert.equal(paragraph.attrs.textAlign, "center");
  assert.equal(expected.content.find((node) => node.type === "orderedList").attrs.start, 3);
  assert.deepEqual(
    expected.content
      .find((node) => node.type === "taskList")
      .content.map((node) => node.attrs.checked),
    [true, false],
  );
  assert.equal(expected.content.find((node) => node.type === "codeBlock").attrs.language, "python");
  assert.match(editor.getHTML(), /data-language="python"/);
  for (let cycle = 0; cycle < 2; cycle++) {
    const saved = sanitizeRichHtml(editor.getHTML());
    assert.doesNotMatch(saved.html, /Plain TextCC\+\+|<select|<script>/);
    editor.commands.setContent(prepareEditorHtml(saved.html));
    assert.deepEqual(editor.getJSON(), expected, `cycle ${cycle + 1}`);
  }
});

test("native and HTML atom blocks coexist; editing one atom leaves its neighbors intact", () => {
  const editor = create(
    '<p>Before</p><div data-html-block="true"><details><summary>Details</summary><p>Evidence</p></details></div><p>After</p>',
  );
  assert.deepEqual(
    editor.getJSON().content.map((node) => node.type),
    ["paragraph", "htmlBlock", "paragraph"],
  );
  let position;
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "htmlBlock") position = pos;
  });
  assert.equal(typeof position, "number");
  assert.equal(
    editor.commands.insertContentAt(
      { from: position, to: position + 1 },
      {
        type: "htmlBlock",
        attrs: {
          html: sanitizeEditorHtml("<p><strong>Changed</strong></p><script>alert(1)</script>"),
        },
      },
    ),
    true,
  );
  assert.equal(editor.getJSON().content[0].content[0].text, "Before");
  assert.equal(editor.getJSON().content.at(-1).content[0].text, "After");
  assert.doesNotMatch(editor.getHTML(), /<script|編輯原始碼|tiptap-html-block/);
  const saved = sanitizeRichHtml(editor.getHTML());
  assert.match(saved.html, /data-html-block="true"/);
  const reopened = create(saved.html);
  assert.deepEqual(reopened.getJSON(), editor.getJSON());
  assert.equal(editor.commands.undo(), true);
  assert.match(editor.getHTML(), /Evidence/);
});

test("saved nested toggles are preserved as editable safe HTML atoms", () => {
  const editor = create(
    "<p>Native</p><details><summary>Outer</summary><details><summary>Inner</summary><p>Evidence</p></details></details>",
  );
  const before = editor.getJSON();
  assert.equal(before.content[1].type, "htmlBlock");
  assert.match(before.content[1].attrs.html, /<summary>Inner<\/summary>/);
  const reopened = create(sanitizeRichHtml(editor.getHTML()).html);
  assert.deepEqual(reopened.getJSON(), before);
});

test("native table commands insert and edit rows and columns", () => {
  const editor = create("<p></p>");
  assert.equal(editor.commands.insertTable({ rows: 2, cols: 2, withHeaderRow: true }), true);
  assert.equal(editor.commands.addRowAfter(), true);
  assert.equal(editor.commands.addColumnAfter(), true);
  assert.equal(editor.commands.insertContent("Cell value"), true);
  const table = editor.getJSON().content.find((node) => node.type === "table");
  assert.equal(table.content.length, 3);
  assert.equal(table.content[0].content.length, 3);
  const reopened = create(sanitizeRichHtml(editor.getHTML()).html);
  assert.deepEqual(reopened.getJSON(), editor.getJSON());
});

test("HTML blocks reject scripts, unsafe links, active inputs and arbitrary CSS", () => {
  const attack =
    '<div data-html-block="true"><p onclick="alert(1)" style="color:red;position:fixed;background-image:url(https://evil.example);--payload:url(https://evil.example)">Safe</p><script>alert(1)</script><iframe src="https://evil.example"></iframe><a href="javascript:alert(1)">Bad</a><input type="password" value="secret"><input type="checkbox" checked onclick="alert(1)"></div>';
  const client = sanitizeEditorHtml(attack);
  assert.doesNotMatch(
    client,
    /onclick|<script|<iframe|javascript:|password|secret|position|url\(|--payload/,
  );
  assert.match(client, /color: red/);
  const editor = create(attack);
  const saved = sanitizeRichHtml(editor.getHTML());
  assert.doesNotMatch(
    saved.html,
    /onclick|<script|<iframe|javascript:|password|secret|position|url\(/,
  );
  assert.match(saved.html, /disabled/);
  const reopened = create(saved.html);
  assert.equal(reopened.getJSON().content[0].type, "htmlBlock");
});

test("oversized HTML fails explicitly without replacing a document", () => {
  const editor = create("<p>Keep me</p>");
  assert.throws(() => prepareEditorHtml("x".repeat(80001)), /80,000/);
  assert.equal(editor.getText(), "Keep me");
});

test("block conversion preserves selected text; slash insertion removes only its trigger", () => {
  const editor = create("<p>Keep selected text</p>");
  editor.commands.setTextSelection({ from: 1, to: 5 });
  const from = editor.state.selection.from;
  editor.chain().deleteRange({ from, to: from }).setHeading({ level: 2 }).run();
  assert.equal(editor.state.doc.firstChild.textContent, "Keep selected text");
  assert.equal(editor.getJSON().content[0].type, "heading");
  editor.commands.setContent("<p>/code</p>");
  editor.chain().deleteRange({ from: 1, to: 6 }).toggleCodeBlock().run();
  assert.equal(editor.getJSON().content[0].type, "codeBlock");
  assert.equal(editor.getText().trim(), "");
});

test("empty draft mounts the real React editor without waiting for a transaction", async () => {
  const { registerHooks } = await import("node:module");
  const hooks = registerHooks({
    load(url, context, nextLoad) {
      if (url.endsWith(".module.css"))
        return { format: "module", source: "export default {}", shortCircuit: true };
      return nextLoad(url, context);
    },
  });
  const { default: BlockEditor } =
    await import("../src/features/rich-text/components/block-editor.tsx");
  hooks.deregister();
  const { act, createElement, StrictMode } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const previousAct = globalThis.IS_REACT_ACT_ENVIRONMENT;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const changes = [];
  try {
    await act(async () =>
      root.render(
        createElement(
          StrictMode,
          null,
          createElement(BlockEditor, {
            value: "<p></p>",
            disabled: false,
            onChange: (html) => changes.push(html),
            onSourceModeChange() {},
          }),
        ),
      ),
    );
    assert.ok(
      host.querySelector('.tiptap[contenteditable="true"]'),
      "empty editor is mounted and editable",
    );
    assert.ok(host.querySelector('[aria-label="編輯工具"]'), "toolbar is mounted");
    assert.doesNotMatch(host.textContent, /編輯器載入中/);
    assert.deepEqual(changes, [], "mounting does not trigger autosave");
  } finally {
    await act(async () => root.unmount());
    // useEditor defers destruction to tolerate StrictMode's mount/unmount cycle.
    await new Promise((resolve) => setTimeout(resolve, 10));
    host.remove();
    globalThis.IS_REACT_ACT_ENVIRONMENT = previousAct;
  }
});

test("editor dialogs validate links and preserve source pause, cancel, apply and focus", async () => {
  const { registerHooks } = await import("node:module");
  const hooks = registerHooks({
    load(url, context, nextLoad) {
      if (url.endsWith(".module.css"))
        return { format: "module", source: "export default {}", shortCircuit: true };
      return nextLoad(url, context);
    },
  });
  const { default: BlockEditor } =
    await import("../src/features/rich-text/components/block-editor.tsx");
  hooks.deregister();
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const previousAct = globalThis.IS_REACT_ACT_ENVIRONMENT;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  // jsdom has no layout engine; only geometry is stubbed, not dialog or editor behavior.
  dom.window.Range.prototype.getClientRects = () => [];
  dom.window.Range.prototype.getBoundingClientRect = () => new dom.window.DOMRect();
  const originalRects = dom.window.HTMLElement.prototype.getClientRects;
  const originalScroll = dom.window.HTMLElement.prototype.scrollIntoView;
  const originalScrollBy = dom.window.scrollBy;
  dom.window.scrollBy = () => {};
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  dom.window.HTMLElement.prototype.getClientRects = function () {
    return this.closest('[hidden], [style*="display: none"]')
      ? []
      : [new dom.window.DOMRect(0, 0, 100, 20)];
  };
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const changes = [];
  const pauses = [];
  const button = (container, text) => {
    const found = [...container.querySelectorAll("button")].find(
      (element) => element.textContent.trim() === text,
    );
    assert.ok(found, `button ${text}`);
    return found;
  };
  const settle = async (action) => {
    await act(async () => {
      action();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
  };
  const inputValue = (input, value) => {
    const prototype =
      input.tagName === "TEXTAREA"
        ? dom.window.HTMLTextAreaElement.prototype
        : dom.window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value").set.call(input, value);
    input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  };
  try {
    await act(async () =>
      root.render(
        createElement(BlockEditor, {
          value: '<p><a href="/papers">Paper</a></p>',
          disabled: false,
          onChange: (html) => changes.push(html),
          onSourceModeChange: (open) => pauses.push(open),
        }),
      ),
    );
    const surface = host.querySelector(".tiptap");
    const toolbar = host.querySelector('[aria-label="編輯工具"]');
    await settle(() => button(toolbar, "連結").click());
    let dialog = document.querySelector('[role="dialog"]');
    assert.ok(dialog, "link dialog opens");
    assert.equal(dialog.tagName, "DIV", "no native dialog");
    let input = dialog.querySelector("input");
    assert.ok(document.activeElement === input, `link focus: ${document.activeElement?.tagName}`);
    assert.equal(pauses.at(-1), true);
    assert.equal(surface.getAttribute("contenteditable"), "false");
    await settle(() => inputValue(input, "javascript:alert(1)"));
    await settle(() => button(dialog, "套用連結").click());
    assert.match(dialog.textContent, /安全/);
    assert.deepEqual(changes, [], "invalid link never changes content");
    await settle(() => inputValue(input, "https://example.org/paper"));
    await settle(() => button(dialog, "套用連結").click());
    assert.equal(pauses.at(-1), false);
    assert.ok(document.activeElement === surface, "apply returns focus to editor");
    assert.match(changes.at(-1), /href="https:\/\/example.org\/paper"/);

    await settle(() => button(toolbar, "連結").click());
    dialog = document.querySelector('[role="dialog"]');
    input = dialog.querySelector("input");
    const beforeCancel = changes.length;
    await settle(() => inputValue(input, "https://example.org/not-applied"));
    await settle(() =>
      input.dispatchEvent(
        new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      ),
    );
    assert.equal(changes.length, beforeCancel, "Escape cancels link changes");
    assert.equal(pauses.at(-1), false);
    assert.ok(document.activeElement === surface, "Escape returns focus");

    await settle(() => button(toolbar, "連結").click());
    dialog = document.querySelector('[role="dialog"]');
    await settle(() => inputValue(dialog.querySelector("input"), ""));
    await settle(() => button(dialog, "套用連結").click());
    assert.doesNotMatch(changes.at(-1), /<a\b/);

    const openHtml = async () => {
      await settle(() => button(toolbar, "插入").click());
      await settle(() =>
        [...document.querySelectorAll('[aria-label="插入區塊"] [role="menuitem"]')]
          .find((item) => item.textContent.startsWith("HTML 區塊"))
          .click(),
      );
      const opened = document.querySelector('[role="dialog"]');
      assert.ok(opened.querySelector(".cm-editor"), "code editor is mounted");
      assert.equal(pauses.at(-1), true);
      assert.equal(surface.getAttribute("contenteditable"), "false");
      assert.ok(
        document.activeElement === opened.querySelector(".cm-content"),
        "HTML code editor receives focus",
      );
      return opened;
    };
    const { EditorView } = await import("@codemirror/view");
    const setCode = (container, text) => {
      const view = EditorView.findFromDOM(container.querySelector(".cm-editor"));
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
    };
    dialog = await openHtml();
    const beforeHtml = changes.length;
    await settle(() => setCode(dialog, "<p>Discard me</p>"));
    await settle(() => button(dialog, "取消").click());
    assert.equal(changes.length, beforeHtml, "HTML cancel never autosaves its buffer");
    assert.equal(pauses.at(-1), false);
    assert.ok(document.activeElement === surface, "HTML cancel restores focus");
    dialog = await openHtml();
    await settle(() => setCode(dialog, "<p>Safe block</p><script>alert(1)</script>"));
    assert.match(dialog.textContent, /<script>/, "removed markup is listed before applying");
    await settle(() => button(dialog, "套用區塊").click());
    assert.equal(pauses.at(-1), false);
    assert.ok(document.activeElement === surface, "HTML apply restores focus");
    assert.match(changes.at(-1), /data-html-block="true"/);
    assert.match(changes.at(-1), /Safe block/);
    assert.match(changes.at(-1), /Paper/);
    assert.doesNotMatch(changes.at(-1), /<script/);
  } finally {
    await act(async () => root.unmount());
    await new Promise((resolve) => setTimeout(resolve, 30));
    dom.window.HTMLElement.prototype.getClientRects = originalRects;
    dom.window.HTMLElement.prototype.scrollIntoView = originalScroll;
    dom.window.scrollBy = originalScrollBy;
    host.remove();
    globalThis.IS_REACT_ACT_ENVIRONMENT = previousAct;
  }
});

test("uploaded images round-trip with alt text; pasted external images never enter the editor", () => {
  const src = `/media/content/c${"d".repeat(24)}`;
  const editor = create(
    `<p>Before</p><img src="${src}" alt="Microscope" width="640" height="480"><p>After</p>` +
      `<p><img src="https://example.com/x.png" alt="external"><img src="data:image/png;base64,AA=="></p>`,
  );
  const json = editor.getJSON();
  const images = json.content.filter((node) => node.type === "image");
  assert.deepEqual(
    images.map((node) => ({ ...node.attrs })),
    [{ src, alt: "Microscope", width: 640, height: 480 }],
  );
  const saved = sanitizeRichHtml(editor.getHTML(), { images: "stored" });
  assert.match(
    saved.html,
    new RegExp(`<img src="${src}" alt="Microscope" width="640" height="480">`),
  );
  assert.doesNotMatch(saved.html, /example\.com|data:/);
  // Alt text edited in the editor is what the server stores.
  editor.commands.setContent(prepareEditorHtml(saved.html));
  const position = editor.getJSON().content.findIndex((node) => node.type === "image");
  assert.ok(position > 0);
  editor.commands.command(({ tr, state }) => {
    state.doc.descendants((node, pos) => {
      if (node.type.name === "image")
        tr.setNodeMarkup(pos, undefined, { ...node.attrs, alt: null });
    });
    return true;
  });
  assert.doesNotMatch(editor.getHTML(), /alt=/);
  assert.match(
    sanitizeEditorHtml(`<p src="${src}">x</p><img src="//evil.test/a.png">`),
    /^<p>x<\/p>$/,
  );
});
