import { Eye } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  typeLabels,
  type PublicationAdmin,
} from "@/features/publications/hooks/use-publication-admin";

export function PreviewDialog({ admin, open }: { admin: PublicationAdmin; open: boolean }) {
  const { fields, memberNames, preview } = admin;
  return (
    <Dialog open={open} onOpenChange={(next) => !next && preview.close()}>
      <DialogContent className="flex max-h-[min(90dvh,calc(var(--dialog-viewport-height,100dvh)-2rem))] flex-col gap-0 p-0 sm:max-w-3xl">
        <DialogHeader className="border-b border-border px-6 py-4 text-left">
          <DialogTitle className="flex items-center gap-2 text-sm font-medium">
            <Eye className="size-4 text-muted-foreground" />
            成果預覽
            <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs text-warning">
              不代表已發布
            </span>
          </DialogTitle>
          <DialogDescription className="sr-only">
            以公開頁面的排版檢視目前的成果內容。
          </DialogDescription>
        </DialogHeader>
        <article className="overflow-y-auto px-6 py-8 sm:px-10">
          <p className="text-xs text-muted-foreground">
            {typeLabels[fields.type]} · {fields.year}
            {fields.venue ? ` · ${fields.venue}` : ""}
          </p>
          <h2 className="mt-2 text-2xl leading-snug font-semibold tracking-tight text-pretty">
            {fields.title || "未命名發表物"}
          </h2>
          <p className="mt-2 text-sm">
            {fields.authors
              .map((author) =>
                author.memberId
                  ? (memberNames.get(author.memberId) ?? "成員")
                  : author.externalName || "未填作者",
              )
              .join(", ")}
          </p>
          <div className="mt-4 grid gap-1 text-sm text-muted-foreground">
            {fields.doi && <div>DOI：{fields.doi}</div>}
            {fields.progress && <div>進度：{fields.progress}</div>}
            {fields.projectUrl && <div>網址：{fields.projectUrl}</div>}
          </div>
          {fields.summary && <p className="mt-4 text-pretty">{fields.summary}</p>}
          <div className="rich-text mt-6" dangerouslySetInnerHTML={{ __html: preview.html }} />
        </article>
      </DialogContent>
    </Dialog>
  );
}
