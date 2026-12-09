import { Camera, ImageUp, Minus, Plus, Trash2 } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { toast } from "sonner";
import { DelayedSpinner, useDelayedPending } from "@ncku-hsulab/ui/loading";
import { Button } from "@ncku-hsulab/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@ncku-hsulab/ui/dialog";
import { cn } from "@/lib/utils";
import {
  removeMemberPhoto,
  uploadMemberPhoto,
} from "@/features/members/server/member-photo.functions";
import { useConfirm } from "@/features/workspace/components/confirm";

export type PhotoKind = "avatar" | "portrait";
type Kind = PhotoKind;
type Stamp = string | Date | null | undefined;

const kinds: Record<Kind, { label: string; hint: string; aspect: number }> = {
  avatar: { label: "大頭照", hint: "正方形，用於名錄、作者與頭像", aspect: 1 },
  portrait: { label: "形象照", hint: "直式 3:4，用於個人檔案頁", aspect: 3 / 4 },
};
const errors: Record<string, string> = {
  FORBIDDEN: "沒有權限更換這位成員的照片。",
  INVALID: "無法讀取這個檔案，請換一張 JPEG、PNG 或 WebP 圖片。",
  TOO_LARGE: "檔案超過 8 MB，請先縮小再上傳。",
  UNSUPPORTED: "不支援這種格式，請使用 JPEG、PNG、WebP 或 GIF。",
  NOT_FOUND: "找不到這位成員。",
  RATE_LIMIT: "照片上傳太頻繁，請稍等一分鐘再試。",
  UNAVAILABLE: "照片儲存暫時無法使用，請稍後再試。",
};
const maxBytes = 8 * 1024 * 1024;

const stampValue = (stamp: Stamp) => (stamp ? new Date(stamp).getTime() : null);

/** Large, stacked photo previews with upload, crop and removal. */
export function PhotoEditor({
  memberId,
  avatarUpdatedAt,
  portraitUpdatedAt,
  disabled,
  compact = false,
  only,
  onUploaded,
}: {
  memberId: string;
  avatarUpdatedAt: Stamp;
  portraitUpdatedAt: Stamp;
  disabled?: boolean;
  /** Both photos side by side and small, beside the name (profile editor). */
  compact?: boolean;
  /** Just one of the two photos (開始使用 offers the 大頭照 alone). */
  only?: Kind;
  /** After a photo was uploaded and cropped. */
  onUploaded?: (kind: Kind) => void;
}) {
  // Local copies so a change shows immediately, before the page reloads its data.
  const [stamps, setStamps] = useState<Record<Kind, number | null>>({
    avatar: stampValue(avatarUpdatedAt),
    portrait: stampValue(portraitUpdatedAt),
  });
  const [crop, setCrop] = useState<{ kind: Kind; file: File; url: string } | null>(null);
  useEffect(
    () => () => {
      if (crop) URL.revokeObjectURL(crop.url);
    },
    [crop],
  );

  return (
    <div className={compact ? "flex items-end gap-4" : "grid gap-10"}>
      {(only ? [only] : (Object.keys(kinds) as Kind[])).map((kind) => (
        <PhotoTile
          key={kind}
          compact={compact}
          kind={kind}
          memberId={memberId}
          stamp={stamps[kind]}
          disabled={disabled}
          onPick={(file) => setCrop({ kind, file, url: URL.createObjectURL(file) })}
          onRemoved={() => setStamps((current) => ({ ...current, [kind]: null }))}
        />
      ))}
      <CropDialog
        memberId={memberId}
        crop={crop}
        onClose={() => setCrop(null)}
        onUploaded={(kind, updatedAt) => {
          setStamps((current) => ({ ...current, [kind]: new Date(updatedAt).getTime() }));
          setCrop(null);
          onUploaded?.(kind);
        }}
      />
    </div>
  );
}

function PhotoTile({
  kind,
  memberId,
  stamp,
  disabled,
  onPick,
  onRemoved,
  compact,
}: {
  compact?: boolean;
  kind: Kind;
  memberId: string;
  stamp: number | null;
  disabled?: boolean;
  onPick: (file: File) => void;
  onRemoved: () => void;
}) {
  const confirm = useConfirm();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  // When the Button's own spinner appears (300 ms), the trash icon gives way to it.
  const showBusy = useDelayedPending(busy);
  const config = kinds[kind];
  // The query only defeats this browser's cached copy while editing; public URLs have none.
  const src = stamp ? `/media/members/${encodeURIComponent(memberId)}/${kind}?t=${stamp}` : null;
  const remove = async () => {
    if (
      !(await confirm("公開頁會改顯示姓名縮寫。", {
        title: `移除${config.label}？`,
        confirmLabel: `移除${config.label}`,
        destructive: true,
      }))
    )
      return;
    setBusy(true);
    try {
      const result = await removeMemberPhoto({ data: { memberId, kind } });
      if (!result.ok) return void toast.error(errors[result.error] ?? errors.UNAVAILABLE);
      toast.success(`${config.label}已移除。`);
      onRemoved();
    } catch {
      toast.error(errors.UNAVAILABLE);
    } finally {
      setBusy(false);
    }
  };
  const picker = (
    <input
      ref={input}
      type="file"
      accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
      className="sr-only"
      tabIndex={-1}
      aria-hidden
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        if (file.size > maxBytes) return void toast.error(errors.TOO_LARGE);
        onPick(file);
      }}
    />
  );
  if (compact)
    return (
      <div className="grid justify-items-center gap-1.5">
        {picker}
        <button
          type="button"
          disabled={disabled}
          // Held while the photo is being removed, with no change in look.
          aria-disabled={busy || undefined}
          onClick={() => !busy && input.current?.click()}
          aria-label={`${src ? "更換" : "上傳"}${config.label}`}
          className={cn(
            "group relative grid place-items-center overflow-hidden bg-muted text-muted-foreground hover:outline-2 hover:-outline-offset-2 hover:outline-ring/40 focus-inset",
            kind === "avatar" ? "size-24 rounded-full" : "h-32 w-24 rounded-2xl",
          )}
        >
          {src ? (
            <m.img
              key={src}
              src={src}
              alt=""
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="size-full object-cover"
            />
          ) : (
            <Camera className="size-6" aria-hidden />
          )}
          <span className="absolute inset-x-0 bottom-0 bg-black/45 py-1 text-[11px] text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
            {src ? "更換" : "上傳"}
          </span>
          <DelayedSpinner pending={busy} className="absolute size-5 text-white" />
        </button>
        <span className="text-[12px] text-muted-foreground">{config.label}</span>
        {src && (
          <button
            type="button"
            disabled={disabled || busy}
            onClick={() => void remove()}
            className="text-[12px] text-muted-foreground hover:text-destructive"
          >
            移除
          </button>
        )}
      </div>
    );
  return (
    <section className="grid gap-4 pb-8 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">{config.label}</h3>
          <p className="text-sm text-muted-foreground">{config.hint}</p>
        </div>
        <div className="flex gap-2">
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              if (file.size > maxBytes) return void toast.error(errors.TOO_LARGE);
              onPick(file);
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-tour={kind === "avatar" ? "profile-avatar-upload" : undefined}
            disabled={disabled}
            // Held while the photo is being removed (it would race it), with no change in look.
            aria-disabled={busy || undefined}
            onClick={() => !busy && input.current?.click()}
          >
            <ImageUp />
            {src ? "更換" : "上傳"}
          </Button>
          {src && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              pending={busy}
              aria-label={`移除${config.label}`}
              onClick={async () => {
                if (
                  !(await confirm("公開頁會改顯示姓名縮寫。", {
                    title: `移除${config.label}？`,
                    confirmLabel: `移除${config.label}`,
                    destructive: true,
                  }))
                )
                  return;
                setBusy(true);
                try {
                  const result = await removeMemberPhoto({ data: { memberId, kind } });
                  if (!result.ok)
                    return void toast.error(errors[result.error] ?? errors.UNAVAILABLE);
                  toast.success(`${config.label}已移除。`);
                  onRemoved();
                } catch {
                  toast.error(errors.UNAVAILABLE);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {/* The icon gives way to the Button's spinner only when that appears. */}
              {!showBusy && <Trash2 />}
            </Button>
          )}
        </div>
      </div>
      <div
        className={cn(
          "relative grid w-full place-items-center overflow-hidden rounded-2xl bg-muted text-muted-foreground",
          src
            ? kind === "avatar"
              ? "aspect-square max-w-md"
              : "aspect-[3/4] max-w-lg"
            : "h-56 max-w-xl",
        )}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          {src ? (
            <m.img
              key={src}
              src={src}
              alt={`目前的${config.label}`}
              initial={{ opacity: 0, scale: 1.03 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="size-full object-cover"
            />
          ) : (
            <m.span key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <span className="flex flex-col items-center gap-2 text-sm">
                <Camera className="size-8" aria-hidden />
                尚未上傳{config.label}
              </span>
            </m.span>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}

/**
 * Pan by dragging and zoom with the slider or wheel; the frame is what gets kept. Only the
 * crop rectangle (fractions of the image) goes to the server, which does the actual cut.
 */
function CropDialog({
  memberId,
  crop,
  onClose,
  onUploaded,
}: {
  memberId: string;
  crop: { kind: Kind; file: File; url: string } | null;
  onClose: () => void;
  onUploaded: (kind: Kind, updatedAt: string) => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  // The picked image is decoding: a spinner in the frame only once it takes 300 ms.
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [frameSize, setFrameSize] = useState({ width: 0, height: 0 });
  const [busy, setBusy] = useState(false);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const kind = crop?.kind ?? "avatar";
  const aspect = kinds[kind].aspect;

  useEffect(() => {
    // eslint-disable-next-line react/set-state-in-effect -- reset for each chosen file
    setNatural(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  }, [crop?.url]);

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setFrameSize({ width: element.clientWidth, height: element.clientHeight }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [crop?.url, natural]);

  const base =
    natural && frameSize.width
      ? Math.max(frameSize.width / natural.width, frameSize.height / natural.height)
      : 1;
  const scale = base * zoom;
  const clamp = (x: number, y: number, currentScale = scale) => {
    if (!natural) return { x, y };
    const minX = frameSize.width - natural.width * currentScale;
    const minY = frameSize.height - natural.height * currentScale;
    return { x: Math.min(0, Math.max(minX, x)), y: Math.min(0, Math.max(minY, y)) };
  };
  // Centre the image once both sizes are known.
  useEffect(() => {
    if (!natural || !frameSize.width) return;
    const start = Math.max(frameSize.width / natural.width, frameSize.height / natural.height);
    // eslint-disable-next-line react/set-state-in-effect -- initial placement depends on layout
    setOffset({
      x: (frameSize.width - natural.width * start) / 2,
      y: (frameSize.height - natural.height * start) / 2,
    });
  }, [natural, frameSize.width, frameSize.height]);

  const zoomTo = (next: number) => {
    const clamped = Math.min(3, Math.max(1, next));
    const nextScale = base * clamped;
    // Keep the point under the frame centre in place.
    const cx = (frameSize.width / 2 - offset.x) / scale;
    const cy = (frameSize.height / 2 - offset.y) / scale;
    setZoom(clamped);
    setOffset(
      clamp(frameSize.width / 2 - cx * nextScale, frameSize.height / 2 - cy * nextScale, nextScale),
    );
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    setOffset(
      clamp(
        drag.current.ox + event.clientX - drag.current.x,
        drag.current.oy + event.clientY - drag.current.y,
      ),
    );
  };

  async function upload() {
    if (busy || !crop || !natural) return;
    setBusy(true);
    try {
      const region = {
        x: -offset.x / scale / natural.width,
        y: -offset.y / scale / natural.height,
        width: frameSize.width / scale / natural.width,
        height: frameSize.height / scale / natural.height,
      };
      const form = new FormData();
      form.set("memberId", memberId);
      form.set("kind", crop.kind);
      form.set("crop", JSON.stringify(region));
      form.set("file", crop.file);
      const result = await uploadMemberPhoto({ data: form });
      if (!result.ok) return void toast.error(errors[result.error] ?? errors.UNAVAILABLE);
      toast.success(`${kinds[crop.kind].label}已更新。`);
      onUploaded(crop.kind, result.updatedAt);
    } catch {
      toast.error(errors.UNAVAILABLE);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={Boolean(crop)} onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="gap-0 p-0 sm:max-w-md">
        <DialogHeader className="px-5 pt-5 pb-3 text-left">
          <DialogTitle>調整{kinds[kind].label}</DialogTitle>
          <DialogDescription>拖曳移動，用滑桿或滾輪縮放；框內就是保留的範圍。</DialogDescription>
        </DialogHeader>
        <div className="px-5">
          <div
            ref={frame}
            className="relative mx-auto w-full touch-none overflow-hidden rounded-xl bg-muted select-none"
            style={{ aspectRatio: String(aspect), maxWidth: aspect < 1 ? 300 : 360 }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            onWheel={(event) => zoomTo(zoom - event.deltaY * 0.0015)}
          >
            {crop && (
              <img
                src={crop.url}
                alt=""
                draggable={false}
                onLoad={(event) =>
                  setNatural({
                    width: event.currentTarget.naturalWidth,
                    height: event.currentTarget.naturalHeight,
                  })
                }
                className="absolute top-0 left-0 max-w-none origin-top-left cursor-grab active:cursor-grabbing"
                style={{
                  width: natural ? natural.width * scale : "100%",
                  height: natural ? natural.height * scale : "auto",
                  transform: `translate(${offset.x}px, ${offset.y}px)`,
                  visibility: natural ? "visible" : "hidden",
                }}
              />
            )}
            {/* Avatars are shown round; the dim corners preview what gets hidden. */}
            {kind === "avatar" && (
              <div className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgb(0_0_0/0.45)]" />
            )}
            <DelayedSpinner
              pending={!natural}
              className="absolute inset-0 m-auto size-6 text-muted-foreground"
            />
          </div>
          <div className="mt-4 flex items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="縮小"
              onClick={() => zoomTo(zoom - 0.2)}
            >
              <Minus />
            </Button>
            <input
              type="range"
              min={1}
              max={3}
              step={0.01}
              value={zoom}
              aria-label="縮放"
              onChange={(event) => zoomTo(Number(event.target.value))}
              className="flex-1 accent-primary"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="放大"
              onClick={() => zoomTo(zoom + 0.2)}
            >
              <Plus />
            </Button>
          </div>
        </div>
        <DialogFooter className="px-5 pt-3 pb-5">
          {/* Held while the upload runs, with no change in look. */}
          <Button
            type="button"
            variant="ghost"
            aria-disabled={busy || undefined}
            onClick={busy ? undefined : onClose}
          >
            取消
          </Button>
          <Button
            type="button"
            data-tour="profile-photo-apply"
            onClick={() => void upload()}
            disabled={!natural}
            pending={busy}
          >
            套用並上傳
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
