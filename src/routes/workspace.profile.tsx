import { createFileRoute, redirect, useBlocker } from "@tanstack/react-router";
import {
  ArrowUpRight,
  AtSign,
  BookOpenText,
  FileText,
  IdCard,
  Languages,
  Camera,
  Loader2,
  UserRoundX,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { changeOwnProfile, getOwnProfile } from "@/features/members/server/member-admin.functions";
import { getPublicAuthStatus } from "@/features/auth/public-auth.functions";
import { ContentEditor } from "@/features/rich-text/content-editor";
import { PhotoEditor } from "@/features/members/admin/photo-editor";
import { requireWorkspaceAccess } from "@/features/auth/workspace-access";
import { useConfirm } from "@/features/workspace/ui/confirm";
import { SectionWorkspace } from "@/features/workspace/shell/section-workspace";
import { EmptyState, ErrorState, Notice, Page } from "@/features/workspace/shell/page";
import {
  EnglishProfileFields,
  MemberWorks,
  ProfileContactFields,
  ProfileHero,
  ProfilePreview,
  profileDraft,
  profilePayload,
} from "@/features/members/admin/profile-parts";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

type Item = Extract<Awaited<ReturnType<typeof getOwnProfile>>, { state: "ready" }>["item"];

const messages: Record<string, string> = {
  FORBIDDEN: "登入或成員關聯已失效。請先保存未儲存資料，再重新登入。",
  INVALID: "請檢查姓名、聯絡資訊、網址與簡介長度。",
  CONFLICT: "個人資料已在另一個視窗更新，請重新整理後再編輯。",
  UNAVAILABLE: "暫時無法儲存，請稍後再試。",
};

export const Route = createFileRoute("/workspace/profile")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/profile", "member"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "我的公開頁 — HsuLab 網站管理" }] }),
  loader: async () => {
    const profile = await getOwnProfile();
    const signedIn = profile.state === "ready" || (await getPublicAuthStatus()).signedIn;
    if (profile.state === "FORBIDDEN" && !signedIn)
      throw redirect({
        href: "/auth/login?returnTo=%2Fworkspace%2Fprofile",
        reloadDocument: true,
        headers: { "Cache-Control": "private, no-store" },
      });
    return { profile, signedIn };
  },
  component: Profile,
});

function Profile() {
  const { profile } = Route.useLoaderData();
  if (profile.state === "FORBIDDEN")
    return (
      <Page width="narrow">
        <EmptyState
          icon={<UserRoundX />}
          title="帳號尚未關聯成員資料"
          description="目前帳號尚未關聯實驗室成員資料，請洽網站管理員。"
        />
      </Page>
    );
  if (profile.state !== "ready")
    return (
      <Page width="narrow">
        <ErrorState title="個人資料暫時無法讀取" onRetry={() => window.location.reload()} />
      </Page>
    );
  return <ProfileForm initial={profile.item} />;
}

function ProfileForm({ initial }: { initial: Item }) {
  const confirm = useConfirm();
  const [item, setItem] = useState<Item>(initial);
  const [displayName, setDisplayName] = useState(item.displayName);
  const [title, setTitle] = useState(item.title ?? "");
  const [draft, setDraft] = useState(() => profileDraft(item));
  const [sourceOpen, setSourceOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty =
    sourceOpen ||
    displayName !== item.displayName ||
    title !== (item.title ?? "") ||
    JSON.stringify(draft) !== JSON.stringify(profileDraft(item));

  useBlocker({
    shouldBlockFn: async () =>
      dirty &&
      !(await confirm("尚有未儲存的資料，確定離開？", {
        title: "離開此頁",
        confirmLabel: "放棄變更並離開",
        cancelLabel: "繼續編輯",
        destructive: true,
      })),
    enableBeforeUnload: dirty,
  });

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    let committed = false;
    try {
      const result = await changeOwnProfile({
        data: {
          version: item.version,
          displayName,
          title: title.trim() || null,
          bio: item.bio,
          ...profilePayload(draft, profileDraft(item)),
        },
      });
      if (!result.ok) return setError(messages[result.error]);
      committed = true;
      const refreshed = await getOwnProfile();
      if (refreshed.state !== "ready") throw new Error("Profile refresh unavailable");
      setItem(refreshed.item);
      setDisplayName(refreshed.item.displayName);
      setTitle(refreshed.item.title ?? "");
      setDraft(profileDraft(refreshed.item));
      toast.success("個人資料已儲存。");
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

  const statusText = busy
    ? "儲存中…"
    : sourceOpen
      ? "HTML 編輯中，套用後才能儲存"
      : dirty
        ? "有尚未儲存的變更"
        : "所有變更已儲存";

  return (
    <form onSubmit={(event) => void save(event)}>
      <SectionWorkspace
        title="我的公開頁"
        subtitle={
          <span className={dirty ? "text-warning" : undefined}>
            {item.isListed ? "顯示於公開成員名錄" : "未顯示於公開名錄"} · {statusText}
          </span>
        }
        notice={error ? <Notice tone="error">{error}</Notice> : undefined}
        actions={
          <>
            {item.isListed && (
              <Button type="button" variant="ghost" size="sm" asChild className="max-sm:hidden">
                <a href={`/zh/members/${item.id}`} target="_blank" rel="noreferrer">
                  公開頁
                  <ArrowUpRight />
                </a>
              </Button>
            )}
            <Button type="submit" size="sm" disabled={busy || !dirty || sourceOpen}>
              {busy && <Loader2 className="animate-spin" />}
              儲存
            </Button>
          </>
        }
        hero={
          <ProfileHero
            memberId={item.id}
            name={displayName}
            title={title}
            hasPhoto={Boolean(item.avatarUpdatedAt)}
            listed={item.isListed}
          />
        }
        preview={
          <ProfilePreview
            displayName={displayName}
            title={title}
            draft={draft}
            memberId={item.id}
            hasPhoto={Boolean(item.avatarUpdatedAt)}
          />
        }
        previewTitle="個人頁預覽"
        sections={[
          {
            id: "basics",
            group: "個人資料",
            label: "基本資料",
            icon: IdCard,
            description: "姓名與職稱；是否列在公開名錄由網站管理員設定。",
            content: (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="profile-name">姓名</Label>
                  <Input
                    id="profile-name"
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    required
                    maxLength={180}
                    disabled={busy}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="profile-title">
                    職稱 <span className="font-normal text-muted-foreground">（選填）</span>
                  </Label>
                  <Input
                    id="profile-title"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    maxLength={160}
                    disabled={busy}
                    placeholder="例：博士班研究生"
                  />
                </div>
              </div>
            ),
          },
          {
            id: "photos",
            group: "個人資料",
            label: "照片",
            icon: Camera,
            description: "大頭照用於名錄與作者頭像，形象照用於個人頁；上傳後立即生效。",
            content: (
              <PhotoEditor
                memberId={item.id}
                avatarUpdatedAt={item.avatarUpdatedAt}
                portraitUpdatedAt={item.portraitUpdatedAt}
                disabled={busy}
              />
            ),
          },
          {
            id: "bio",
            group: "內容",
            label: "個人介紹",
            icon: FileText,
            description: "顯示在公開個人頁的主要內容。",
            content: (
              <>
                <span id="content-body-label" className="sr-only">
                  個人介紹
                </span>
                <ContentEditor
                  key={`${item.id}:${item.version}`}
                  value={draft.bioHtml}
                  onChange={(bioHtml) => setDraft((previous) => ({ ...previous, bioHtml }))}
                  disabled={busy}
                  onSourceModeChange={setSourceOpen}
                />
              </>
            ),
          },
          {
            id: "english",
            group: "內容",
            label: "英文版本",
            icon: Languages,
            meta: draft.displayNameEn || draft.bioHtmlEn ? "已填" : undefined,
            description: "英文網站使用的內容；沒填的欄位會顯示中文。",
            content: (
              <EnglishProfileFields
                draft={draft}
                onChange={setDraft}
                disabled={busy}
                bioEditor={
                  <ContentEditor
                    key={`${item.id}:${item.version}:en`}
                    value={draft.bioHtmlEn}
                    onChange={(bioHtmlEn) => setDraft((previous) => ({ ...previous, bioHtmlEn }))}
                    disabled={busy}
                    onSourceModeChange={setSourceOpen}
                  />
                }
              />
            ),
          },
          {
            id: "contact",
            group: "內容",
            label: "聯絡與研究",
            icon: AtSign,
            description: "只填寫願意公開的聯絡方式與研究資訊。",
            content: <ProfileContactFields draft={draft} onChange={setDraft} disabled={busy} />,
          },
          {
            id: "works",
            group: "公開頁",
            label: "公開成果",
            icon: BookOpenText,
            meta: String(item.publications.length + item.posts.length),
            description: "依成果作者關聯及文章建立紀錄自動彙整。",
            content: <MemberWorks item={item} />,
          },
        ]}
      />
    </form>
  );
}
