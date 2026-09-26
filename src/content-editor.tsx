import { lazy, Suspense } from "react";
import { ClientOnly } from "@tanstack/react-router";
export type ContentEditorProps = {
  value: string;
  onChange: (html: string) => void;
  disabled: boolean;
  onSourceModeChange: (open: boolean) => void;
};
const BlockEditor = lazy(() => import("./block-editor"));
export function ContentEditor(props: ContentEditorProps) {
  const loading = <output>編輯器載入中…</output>;
  return (
    <ClientOnly fallback={loading}>
      <Suspense fallback={loading}>
        <BlockEditor {...props} />
      </Suspense>
    </ClientOnly>
  );
}
