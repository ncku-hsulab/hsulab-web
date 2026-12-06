import { useBlocker } from "@tanstack/react-router";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { Notice } from "@ncku-hsulab/ui/page-layout";
import { Segmented } from "@ncku-hsulab/ui/segmented";
import { SaveBar } from "@ncku-hsulab/ui/settings-page";
import { TabIntro } from "@ncku-hsulab/ui/tab-intro";
import { changeOwnProfile, getOwnProfile } from "@/features/members/server/member-admin.functions";
import { useConfirm } from "@/features/workspace/components/confirm";
import type { EditLanguage } from "@/features/workspace/components/language-switch";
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
 * Told whether the category on screen holds unsaved or saving changes, so the profile page takes
 * a newer read of the profile only when nothing would be lost.
 */
export const ProfileEditingContext = createContext<((editing: boolean) => void) | null>(null);

/**
 * One category's page: its ⓘ, the editing language where it has English fields, the form, and
 * 儲存 on the nav bar (SaveBar). Leaving with unsaved changes asks first.
 */
export function SectionPage({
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
  /** The page's explanation, behind its ⓘ. */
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
  const reportEditing = useContext(ProfileEditingContext);
  const editing = dirty || busy || Boolean(blockedReason);
  useEffect(() => {
    reportEditing?.(editing);
    return () => reportEditing?.(false);
  }, [reportEditing, editing]);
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
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (dirty && !busy && !blockedReason) onSave?.();
  };
  return (
    <form onSubmit={submit}>
      <TabIntro info={note} />
      {lang && onLang && (
        <Segmented
          label="編輯語言"
          size="sm"
          className="mb-5"
          value={lang}
          disabled={Boolean(blockedReason)}
          onChange={onLang}
          options={[
            { value: "zh", label: "中文" },
            {
              value: "en",
              label: (
                <span className="flex items-center gap-1.5">
                  English
                  {englishMissing && (
                    <span
                      className="size-1.5 rounded-full bg-muted-foreground/40"
                      aria-label="尚未填寫"
                    />
                  )}
                </span>
              ),
            },
          ]}
        />
      )}
      {blockedReason && (
        <Notice tone="warning" className="mb-5">
          {blockedReason}
        </Notice>
      )}
      {children}
      {onSave && (
        <SaveBar
          label="儲存"
          tour="profile-save"
          busy={busy}
          disabled={!dirty || Boolean(blockedReason)}
          error={error}
        />
      )}
    </form>
  );
}
