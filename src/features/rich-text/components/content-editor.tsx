import { lazy, Suspense } from "react";
import { ClientOnly } from "@tanstack/react-router";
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
  const loading = (
    <output className="grid gap-3" aria-label="編輯器載入中">
      <span className="h-10 animate-pulse rounded-lg bg-muted" />
      <span className="h-4 w-3/4 animate-pulse rounded bg-muted" />
      <span className="h-4 w-2/3 animate-pulse rounded bg-muted" />
      <span className="sr-only">編輯器載入中…</span>
    </output>
  );
  return (
    <ClientOnly fallback={loading}>
      <Suspense fallback={loading}>
        <BlockEditor {...props} />
      </Suspense>
    </ClientOnly>
  );
}
