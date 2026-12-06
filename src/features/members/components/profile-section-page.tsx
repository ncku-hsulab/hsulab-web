import { Link, useBlocker } from "@tanstack/react-router";
import { ChevronLeft, Loader2 } from "lucide-react";
import { useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@ncku-hsulab/ui/button";
import { cn } from "@/lib/utils";
import { changeOwnProfile, getOwnProfile } from "@/features/members/server/member-admin.functions";
import { useConfirm } from "@/features/workspace/components/confirm";
import { LanguageSwitch, type EditLanguage } from "@/features/workspace/components/language-switch";
import { Notice } from "@/features/workspace/components/page-layout";
import { profileDraft, profilePayload, type ProfileDraft } from "./profile-parts";

export type Item = Extract<Awaited<ReturnType<typeof getOwnProfile>>, { state: "ready" }>["item"];

export const messages: Record<string, string> = {
  FORBIDDEN: "登入或成員關聯已失效。請先保存未儲存資料，再重新登入。",
  INVALID: "請檢查姓名、聯絡資訊、網址與簡介長度。",
  CONFLICT: "個人資料已在另一個視窗更新，請重新整理後再編輯。",
  ALT_REQUIRED: "個人介紹的每張圖片都需要替代文字，補上後再儲存。",
  UNAVAILABLE: "暫時無法儲存，請稍後再試。",
};

export type SectionProps = {
  item: Item;
  onSaved: (item: Item) => void;
  lang: EditLanguage;
  onLang: (lang: EditLanguage) => void;
};

/**
 * Saves one category. The API takes the whole profile, so fields outside the category are
 * sent as last saved; the version check still rejects edits made elsewhere meanwhile.
 */
export function useProfileSave(item: Item, onSaved: (item: Item) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(change: {
    displayName?: string;
    title?: string;
    draft?: Partial<ProfileDraft>;
  }) {
    setBusy(true);
    setError("");
    let committed = false;
    try {
      const base = profileDraft(item);
      const result = await changeOwnProfile({
        data: {
          version: item.version,
          displayName: change.displayName ?? item.displayName,
          title: change.title === undefined ? item.title : change.title.trim() || null,
          bio: item.bio,
          ...profilePayload({ ...base, ...change.draft }, base),
        },
      });
      if (!result.ok) return void setError(messages[result.error] ?? messages.UNAVAILABLE!);
      committed = true;
      const refreshed = await getOwnProfile();
      if (refreshed.state !== "ready") throw new Error("Profile refresh unavailable");
      toast.success("公開頁已更新。");
      onSaved(refreshed.item);
    } catch {
      setError(
        committed
          ? "已儲存，但無法重新讀取；請重新整理。"
          : "無法確認儲存結果；請先重新整理再重試。",
      );
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, save };
}

/**
 * One category's page: a sticky bar with the way back (phones), its name, save state, the
 * editing language and save. Leaving with unsaved changes asks first.
 */
export function SectionPage({
  title,
  note,
  lang,
  onLang,
  englishMissing,
  dirty = false,
  busy = false,
  error,
  blockedReason,
  onSave,
  children,
}: {
  title: string;
  note?: ReactNode;
  lang?: EditLanguage;
  onLang?: (lang: EditLanguage) => void;
  englishMissing?: boolean;
  dirty?: boolean;
  busy?: boolean;
  error?: string;
  /** Why saving is paused (e.g. the HTML block dialog is open). */
  blockedReason?: string;
  onSave?: () => void;
  children: ReactNode;
}) {
  const confirm = useConfirm();
  useBlocker({
    shouldBlockFn: async () =>
      dirty &&
      !(await confirm("還沒儲存的資料會遺失。", {
        title: "放棄變更並離開？",
        confirmLabel: "放棄變更並離開",
        cancelLabel: "繼續編輯",
        destructive: true,
      })),
    enableBeforeUnload: dirty,
  });
  const status = busy ? "儲存中…" : (blockedReason ?? (dirty ? "尚未儲存" : "已儲存"));
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (dirty && !busy && !blockedReason) onSave?.();
  };
  return (
    <form onSubmit={submit} className="flex min-h-full flex-col pb-28 lg:pb-12">
      <div className="sticky top-14 z-20 bg-background/90 backdrop-blur lg:top-0">
        <div className="flex h-14 items-center gap-2 px-2 lg:px-0">
          <Link
            to="/workspace/profile"
            search={{}}
            aria-label="回到我的公開頁"
            data-tour="profile-back"
            className="grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden"
          >
            <ChevronLeft className="size-5" aria-hidden />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[17px] leading-tight font-semibold lg:text-xl">{title}</h1>
            {onSave && (
              <p
                className={cn(
                  "flex items-center gap-1.5 text-[12px]",
                  dirty || blockedReason ? "text-warning" : "text-muted-foreground",
                )}
              >
                <span
                  className={cn(
                    "size-1.5 shrink-0 rounded-full",
                    dirty || blockedReason ? "bg-warning" : "bg-success",
                  )}
                />
                <span className="truncate">{status}</span>
              </p>
            )}
          </div>
          {lang && onLang && (
            <LanguageSwitch
              value={lang}
              onChange={onLang}
              disabled={Boolean(blockedReason)}
              status={{ en: englishMissing ? "未填" : undefined }}
            />
          )}
          {onSave && (
            <Button
              type="submit"
              size="sm"
              data-tour="profile-save"
              disabled={!dirty || busy || Boolean(blockedReason)}
              className="mr-1 lg:mr-0"
            >
              {busy && <Loader2 className="animate-spin" />}
              儲存
            </Button>
          )}
        </div>
      </div>
      <div className="grid flex-1 content-start gap-5 px-4 pt-3 lg:px-0 lg:pt-4">
        {error && <Notice tone="error">{error}</Notice>}
        {note && <p className="-mt-1 text-[13px] text-pretty text-muted-foreground">{note}</p>}
        {children}
      </div>
    </form>
  );
}

/**
 * Clicking anywhere on a field's soft surface (its padding included) focuses the field, as if
 * the whole surface were the input. Clicks on the control itself or on links keep their own
 * behaviour.
 */
export function focusFieldFromSurface(event: MouseEvent<HTMLElement>, id: string) {
  const target = event.target as HTMLElement;
  if (target.closest("input, textarea, select, button, a, label, [contenteditable='true']")) return;
  const field = document.getElementById(id);
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) {
    field?.focus();
    return;
  }
  if (field.disabled) return;
  field.focus();
  // Caret at the end, where a person clicking beside the text expects it.
  const end = field.value.length;
  try {
    field.setSelectionRange(end, end);
  } catch {
    // Some input types (email, number) do not support selection ranges.
  }
}

/** A labelled field on a soft surface; no frames. */
export function FieldCard({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- pointer convenience only; the labelled field stays keyboard-focusable.
    <div
      className="grid cursor-text gap-1 rounded-2xl bg-muted/45 px-4 pt-3 pb-2 focus-within:bg-muted/70"
      onClick={(event) => focusFieldFromSurface(event, id)}
    >
      <label htmlFor={id} className="text-[12.5px] font-medium text-muted-foreground">
        {label}
      </label>
      {children}
      {hint && <p className="pb-1 text-[12px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export const fieldInput =
  "w-full bg-transparent py-1.5 text-[16px] outline-none placeholder:text-muted-foreground/70 disabled:opacity-60";
