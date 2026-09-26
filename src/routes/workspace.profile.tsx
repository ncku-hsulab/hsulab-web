import { createFileRoute, Link, redirect, useBlocker } from "@tanstack/react-router";
import { ArrowUpRight, Loader2, UserRoundX } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { changeOwnProfile, getOwnProfile } from "../member-admin.functions";
import { getPublicAuthStatus } from "../public-auth.functions";
import { ContentEditor } from "../content-editor";
import { requireWorkspaceAccess } from "../workspace-access";
import { useConfirm } from "../workspace/confirm";
import {
  EmptyState,
  ErrorState,
  Notice,
  Page,
  PageHeader,
  SectionCard,
} from "../workspace/shell/page";
import {
  MemberWorks,
  ProfileContactFields,
  ProfilePreview,
  profileDraft,
  profilePayload,
} from "../workspace/profile/profile-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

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
  const reduced = useReducedMotion();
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

  const saveButton = (
    <Button type="submit" disabled={busy || !dirty || sourceOpen}>
      {busy && <Loader2 className="animate-spin" />}
      儲存變更
    </Button>
  );

  return (
    <Page width="wide">
      <form onSubmit={(event) => void save(event)}>
        <PageHeader
          title="我的公開頁"
          description={
            item.isListed
              ? "顯示於公開成員名錄。是否列出由網站管理員設定；這裡不會變更單一入口帳號。"
              : "目前未顯示於公開成員名錄；是否列出由網站管理員設定。"
          }
          actions={
            <>
              {item.isListed && (
                <Button variant="outline" asChild>
                  <Link to="/members/$id" params={{ id: item.id }} target="_blank" rel="noreferrer">
                    查看公開頁
                    <ArrowUpRight />
                  </Link>
                </Button>
              )}
              <span className="hidden sm:inline-flex">{saveButton}</span>
            </>
          }
        />
        {error && (
          <Notice tone="error" className="mb-5">
            {error}
          </Notice>
        )}
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="grid min-w-0 content-start gap-6">
            <SectionCard title="基本資料">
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
            </SectionCard>
            <SectionCard title="個人介紹" description="顯示在公開個人頁的主要內容。">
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
              {sourceOpen && (
                <Notice tone="warning" className="mt-3">
                  請先套用或取消 HTML 編輯，再儲存。
                </Notice>
              )}
            </SectionCard>
            <SectionCard
              title="聯絡與研究資訊"
              description="這些欄位用於公開個人頁，請只填寫願意公開的資訊。"
            >
              <ProfileContactFields draft={draft} onChange={setDraft} disabled={busy} />
            </SectionCard>
            <SectionCard
              title="公開成果與文章"
              description="依成果作者關聯及文章建立紀錄自動彙整。"
            >
              <MemberWorks item={item} />
            </SectionCard>
          </div>
          <aside className="hidden lg:block">
            <div className="sticky top-6 grid gap-3">
              <ProfilePreview displayName={displayName} title={title} draft={draft} />
            </div>
          </aside>
        </div>

        <AnimatePresence>
          {dirty && (
            <motion.div
              initial={reduced ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl border border-border bg-foreground px-4 py-2.5 text-sm text-background shadow-float lg:bottom-6"
            >
              <span>有尚未儲存的變更</span>
              <Button
                type="submit"
                size="sm"
                disabled={busy || sourceOpen}
                className="bg-marker text-foreground hover:bg-marker/85"
              >
                {busy && <Loader2 className="animate-spin" />}
                儲存
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </form>
    </Page>
  );
}
