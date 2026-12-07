import { useRef } from "react";
import { ImageUp } from "lucide-react";
import { Button } from "@ncku-hsulab/ui/button";
import { useDelayedPending } from "@ncku-hsulab/ui/loading";
import { Notice } from "@ncku-hsulab/ui/page-layout";
import { useSeoSection } from "@/features/site/hooks/use-seo-section";
import { uploadShareImageFn } from "@/features/site/server/site-seo.functions";
import { InfoTip } from "@ncku-hsulab/ui/info-tip";
import { errorMessages } from "./seo-form-parts";

const maxBytes = 8 * 1024 * 1024;
const types = ["image/jpeg", "image/png", "image/webp"];

/** The picture link previews show for every page without its own (members use theirs). */
export function SeoImageSection({
  imageUrl,
  custom,
  canUpload,
  reload,
}: {
  imageUrl: string;
  custom: boolean;
  canUpload: boolean;
  reload: () => Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const section = useSeoSection(reload);
  const slowUpload = useDelayedPending(section.busy);

  const upload = (file: File) => {
    if (!types.includes(file.type)) return section.setError(errorMessages.UNSUPPORTED!);
    if (file.size > maxBytes) return section.setError(errorMessages.TOO_LARGE!);
    const form = new FormData();
    form.set("file", file);
    void section.run(
      () =>
        uploadShareImageFn({ data: form }) as Promise<{ ok: true } | { ok: false; error: string }>,
      "分享圖片已更新，公開網站約一分鐘內更新",
    );
  };

  return (
    <div className="grid gap-5">
      <p className="px-1 text-[13px] font-medium text-muted-foreground">
        {custom ? "目前使用上傳的圖片" : "目前使用網站內建圖片"}
        <InfoTip label="分享圖片">
          <span className="block">
            在 LINE、Discord、Facebook、X 等貼上網站連結時顯示的圖片。成員頁有照片時改用成員照片。
          </span>
          <span className="mt-1.5 block">
            上傳後會裁成 1200×630（橫向 1.91:1）並移除拍攝資訊；重要內容請放在中間。接受
            JPEG、PNG、WebP，最大 8 MB。各平台可能快取舊圖數小時到數天。
          </span>
        </InfoTip>
      </p>
      <img
        src={imageUrl}
        alt="目前的分享圖片"
        width={1200}
        height={630}
        className="aspect-[1200/630] h-auto w-full max-w-2xl rounded-2xl bg-muted object-cover"
      />
      {section.error && <Notice tone="error">{section.error}</Notice>}
      {!canUpload && <Notice tone="warning">網站尚未設定檔案儲存空間，暫時無法上傳圖片。</Notice>}
      <div className="flex flex-wrap items-center gap-2">
        {custom && (
          <Button
            variant="ghost"
            // Held while an upload runs (it would race it), with no change in look.
            aria-disabled={section.busy || undefined}
            onClick={section.busy ? undefined : () => void section.reset("image", "分享圖片")}
          >
            恢復預設
          </Button>
        )}
        <input
          ref={input}
          type="file"
          accept={types.join(",")}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) upload(file);
          }}
        />
        <Button
          className="ml-auto"
          disabled={!canUpload}
          pending={section.busy}
          onClick={() => input.current?.click()}
        >
          {/* The icon gives way to the Button's spinner only when that appears (300 ms). */}
          {!slowUpload && <ImageUp aria-hidden />}
          {custom ? "更換圖片" : "上傳圖片"}
        </Button>
      </div>
    </div>
  );
}
