import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

/**
 * Upload placeholders: a widget marks where each image will go while it uploads, and moves
 * with the text typed around it. When the upload finishes, the image replaces the widget;
 * if the surrounding text was deleted meanwhile, the image is not inserted.
 */

type Meta = { add: { id: string; pos: number; name: string } } | { remove: { id: string } };
const key = new PluginKey<DecorationSet>("contentImageUpload");

function placeholder(name: string): HTMLElement {
  const element = document.createElement("div");
  element.className = "editor-image-upload";
  element.setAttribute("role", "status");
  element.setAttribute("contenteditable", "false");
  const bar = document.createElement("span");
  bar.className = "editor-image-upload__bar";
  const label = document.createElement("span");
  label.className = "editor-image-upload__label";
  label.textContent = `上傳圖片中 · ${name}`;
  element.append(bar, label);
  return element;
}

export const ImageUploadPlaceholders = Extension.create({
  name: "imageUploadPlaceholders",
  addProseMirrorPlugins: () => [
    new Plugin<DecorationSet>({
      key,
      state: {
        init: () => DecorationSet.empty,
        apply(tr, set) {
          let next = set.map(tr.mapping, tr.doc);
          const meta = tr.getMeta(key) as Meta | undefined;
          if (meta && "add" in meta) {
            const { id, pos, name } = meta.add;
            next = next.add(tr.doc, [
              Decoration.widget(Math.min(pos, tr.doc.content.size), () => placeholder(name), {
                id,
                side: 1,
              }),
            ]);
          } else if (meta && "remove" in meta)
            next = next.remove(
              next.find(undefined, undefined, (spec) => spec.id === meta.remove.id),
            );
          return next;
        },
      },
      props: {
        decorations(state) {
          return key.getState(state);
        },
      },
    }),
  ],
});

export const addUploadPlaceholder = (state: EditorState, id: string, pos: number, name: string) =>
  state.tr.setMeta(key, { add: { id, pos, name } } satisfies Meta);

export const removeUploadPlaceholder = (state: EditorState, id: string) =>
  state.tr.setMeta(key, { remove: { id } } satisfies Meta);

/** Where the placeholder is now, or null when it was deleted with its surroundings. */
export function uploadPlaceholderPosition(state: EditorState, id: string): number | null {
  const found = key.getState(state)?.find(undefined, undefined, (spec) => spec.id === id) ?? [];
  return found[0]?.from ?? null;
}

/** Images asked for alt text right after upload: their views focus the alt field once. */
const altPrompts = new Set<string>();
export const promptAltFor = (src: string) => altPrompts.add(src);
export const takeAltPrompt = (src: string) => altPrompts.delete(src);
