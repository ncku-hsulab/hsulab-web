import { lazy, Suspense } from "react";
import { ClientOnly } from "@tanstack/react-router";
import { DelayedFallback } from "@ncku-hsulab/ui/loading";
export type ContentEditorProps = {
  value: string;
  onChange: (html: string) => void;
  disabled: boolean;
  onSourceModeChange: (open: boolean) => void;
  /** Id of the element naming this editor; pages with two editors pass their own. */
  labelledBy?: string;
  /** Offer image upload (button, paste, drop); bodies that cannot hold images leave it off. */
  images?: boolean;
};
const BlockEditor = lazy(() => import("./block-editor"));
export function ContentEditor(props: ContentEditorProps) {
  // While the editor's code arrives: after 300 ms the toolbar's place, the body stays empty.
  const loading = (
    <DelayedFallback>
      <output className="block" aria-label="編輯器載入中">
        <span className="block h-10 rounded-lg bg-placeholder" />
        <span className="sr-only">編輯器載入中…</span>
      </output>
    </DelayedFallback>
  );
  return (
    <ClientOnly fallback={loading}>
      <Suspense fallback={loading}>
        <BlockEditor {...props} />
      </Suspense>
    </ClientOnly>
  );
}
