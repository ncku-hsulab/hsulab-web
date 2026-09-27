import { createFileRoute, getRouteApi, redirect } from "@tanstack/react-router";
import {
  ArrowLeft,
  ChevronRight,
  Eye,
  History,
  Link2,
  Link2Off,
  Loader2,
  Plus,
  Search,
  Users,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { getAdminMembers } from "../member-admin.functions";
import { getPublicAuthStatus } from "../public-auth.functions";
import { ContentEditor } from "../content-editor";
import { PhotoEditor } from "../workspace/profile/photo-editor";
import { requireWorkspaceAccess } from "../workspace-access";
import {
  CreateFab,
  EmptyState,
  ErrorState,
  Notice,
  Page,
  PageHeader,
  SectionCard,
} from "../workspace/shell/page";
import { Segmented } from "../workspace/segmented";
import {
  MemberWorks,
  EnglishProfileFields,
  ProfileContactFields,
  ProfilePreview,
} from "../workspace/profile/profile-parts";
import {
  memberMessages,
  useMemberAdmin,
  type MemberAdmin,
  type Visibility,
} from "../workspace/members/use-member-admin";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatTaipei } from "../workspace/format-date";

export const Route = createFileRoute("/workspace/members")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/members", "admin"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "成員與帳號 — HsuLab 網站管理" }] }),
  loader: async () => {
    const listing = await getAdminMembers({ data: { query: "", visibility: "all", cursor: null } });
    const signedIn = listing.state === "ready" || (await getPublicAuthStatus()).signedIn;
    if (listing.state === "FORBIDDEN" && !signedIn)
      throw redirect({
        href: "/auth/login?returnTo=%2Fworkspace%2Fmembers",
        reloadDocument: true,
        headers: { "Cache-Control": "private, no-store" },
      });
    return { listing, signedIn };
  },
  component: MembersPage,
});

const visibilityOptions: { value: Visibility; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "listed", label: "公開名錄" },
  { value: "hidden", label: "不顯示" },
];
const historyNames: Record<string, string> = {
  create: "建立",
  update: "更新",
  "self-update": "本人更新",
  link: "綁定帳號",
  unlink: "解除綁定",
};

const layout = getRouteApi("/workspace");

function MembersPage() {
  const { listing } = Route.useLoaderData();
  const { identity } = layout.useLoaderData();
  const selfId = identity?.state === "authenticated" ? (identity.member?.id ?? null) : null;
  const admin = useMemberAdmin(listing, selfId);
  if (admin.listing.state === "FORBIDDEN")
    return (
      <Page width="narrow">
        <ErrorState
          title="需要網站管理權限"
          description="請先以已授權的網站管理員帳號登入。"
          action={
            <Button asChild>
              <a href="/auth/login?returnTo=%2Fworkspace%2Fmembers">前往登入</a>
            </Button>
          }
        />
      </Page>
    );
  if (admin.listing.state !== "ready")
    return (
      <Page width="narrow">
        <ErrorState
          title="成員資料暫時無法讀取"
          onRetry={() => void admin.actions.loadFirst(admin.filters.applied)}
          retrying={admin.loading}
        />
      </Page>
    );
  return admin.mode === "list" ? <MemberList admin={admin} /> : <MemberEditor admin={admin} />;
}

function MemberList({ admin }: { admin: MemberAdmin }) {
  const { listing, filters, actions, loading, busy, error } = admin;
  const items = listing.state === "ready" ? listing.items : [];
  const filtered = Boolean(filters.applied.query) || filters.applied.visibility !== "all";
  return (
    <Page className="max-lg:pb-24">
      <PageHeader
        eyebrow="系統"
        title="成員與帳號"
        description="成員檔案可以先建立，之後再綁定單一入口帳號。隱藏名錄不會刪除既有論文的作者署名。"
        actions={
          <Button className="max-lg:hidden" onClick={() => void actions.create()} disabled={busy}>
            <Plus />
            新增成員
          </Button>
        }
      />
      {error && (
        <Notice tone="error" className="mb-4">
          {error}
        </Notice>
      )}
      <div className="sticky top-14 z-20 -mx-4 mb-4 flex flex-wrap items-center gap-2 border-b border-border/60 bg-background/95 px-4 py-2.5 backdrop-blur sm:gap-3 sm:-mx-6 sm:px-6 lg:top-0 lg:-mx-10 lg:px-10">
        <form
          className="relative min-w-0 flex-1 sm:max-w-sm"
          onSubmit={(event) => {
            event.preventDefault();
            void actions.loadFirst({ query: filters.query, visibility: filters.visibility });
          }}
        >
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder="搜尋姓名或職稱"
            aria-label="搜尋姓名或職稱"
            value={filters.query}
            maxLength={100}
            onChange={(event) => filters.setQuery(event.target.value)}
            className="h-10 bg-card pl-9"
          />
        </form>
        <Segmented
          label="公開狀態"
          value={filters.visibility}
          options={visibilityOptions}
          onChange={(next) => {
            filters.setVisibility(next);
            void actions.loadFirst({ query: filters.query, visibility: next });
          }}
        />
        <output
          aria-live="polite"
          className="text-[13px] text-muted-foreground max-sm:sr-only sm:ml-auto"
        >
          {loading ? "正在更新…" : `已載入 ${items.length} 位`}
        </output>
      </div>
      {items.length === 0 && loading ? (
        <div className="grid gap-2">
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-16 rounded-xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title={filtered ? "沒有符合條件的成員" : "尚無成員資料"}
          description={filtered ? "試試其他關鍵字或切換狀態。" : "新增第一位成員，之後可綁定帳號。"}
        />
      ) : (
        <ul
          aria-busy={loading}
          className={cn(
            "divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-soft",
            loading && "opacity-60",
          )}
        >
          {items.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                disabled={busy || loading}
                onClick={() => void actions.openMember(entry.id)}
                className="group flex w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-accent/40 disabled:cursor-wait sm:px-5"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-sm font-semibold text-secondary-foreground">
                  {entry.displayName.slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium group-hover:text-primary">
                    {entry.displayName}
                  </span>
                  <span className="block truncate text-[13px] text-muted-foreground">
                    {entry.title || "未填職稱"}
                  </span>
                </span>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
                    entry.isListed
                      ? "bg-success-soft text-success"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  {entry.isListed ? "公開名錄" : "不顯示"}
                </span>
                <ChevronRight className="hidden size-4 text-muted-foreground sm:block" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {listing.state === "ready" && listing.nextCursor && (
        <div className="mt-4 flex justify-center">
          <Button variant="outline" disabled={loading} onClick={() => void actions.loadMore()}>
            {loading && <Loader2 className="animate-spin" />}
            載入更多
          </Button>
        </div>
      )}
      <CreateFab label="新增成員" disabled={busy} onClick={() => void actions.create()} />
    </Page>
  );
}

function MemberEditor({ admin }: { admin: MemberAdmin }) {
  const { item, mode, fields, busy, dirty, error, actions, account } = admin;
  const reduced = useReducedMotion();
  const saveDisabled = busy || account.busy || fields.sourceOpen || Boolean(item && !dirty);
  return (
    <Page width="wide">
      <form onSubmit={(event) => void actions.save(event)}>
        <div className="mb-5 flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-2 text-muted-foreground"
            disabled={busy || account.busy}
            onClick={() => void actions.backToList()}
          >
            <ArrowLeft />
            成員列表
          </Button>
        </div>
        <PageHeader
          title={mode === "create" ? "新增成員" : fields.displayName || "未命名成員"}
          description={
            mode === "create"
              ? "建立成員檔案；儲存後可綁定單一入口帳號。"
              : `${item?.accountLinked ? "已連結單一入口帳號" : "尚未連結帳號"} · 版本 ${item?.version}`
          }
          actions={
            <>
              <Popover>
                <PopoverTrigger asChild>
                  <Button type="button" variant="outline" className="lg:hidden">
                    <Eye />
                    預覽
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] p-0">
                  <ProfilePreview
                    displayName={fields.displayName}
                    title={fields.title}
                    draft={fields.draft}
                  />
                </PopoverContent>
              </Popover>
              <Button type="submit" disabled={saveDisabled}>
                {busy && <Loader2 className="animate-spin" />}
                {mode === "create" ? "建立成員" : "儲存"}
              </Button>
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
                  <Label htmlFor="member-name">姓名</Label>
                  <Input
                    id="member-name"
                    value={fields.displayName}
                    onChange={(event) => fields.setDisplayName(event.target.value)}
                    required
                    maxLength={180}
                    disabled={busy}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="member-title">
                    職稱 <span className="font-normal text-muted-foreground">（選填）</span>
                  </Label>
                  <Input
                    id="member-title"
                    value={fields.title}
                    onChange={(event) => fields.setTitle(event.target.value)}
                    maxLength={160}
                    disabled={busy}
                  />
                </div>
              </div>
              <label
                htmlFor="member-listed"
                className="mt-4 flex min-h-12 items-center justify-between gap-4 rounded-lg border border-border px-3.5 py-2.5"
              >
                <span>
                  <span className="block text-sm font-medium">顯示在公開成員名錄</span>
                  <span className="block text-xs text-muted-foreground">
                    隱藏名錄不會刪除既有論文的作者署名。
                  </span>
                </span>
                <Switch
                  id="member-listed"
                  checked={fields.isListed}
                  onCheckedChange={fields.setIsListed}
                  disabled={busy}
                />
              </label>
            </SectionCard>
            {item && (
              <SectionCard title="照片" description="上傳後立即生效，不需要按儲存。">
                <PhotoEditor
                  memberId={item.id}
                  avatarUpdatedAt={item.avatarUpdatedAt}
                  portraitUpdatedAt={item.portraitUpdatedAt}
                  disabled={busy || account.busy}
                />
              </SectionCard>
            )}
            <SectionCard title="個人介紹">
              <span id="content-body-label" className="sr-only">
                成員介紹
              </span>
              <ContentEditor
                key={item ? `${item.id}:${item.version}` : "new"}
                value={fields.draft.bioHtml}
                onChange={(bioHtml) => fields.setDraft((previous) => ({ ...previous, bioHtml }))}
                disabled={busy || account.busy}
                onSourceModeChange={fields.setSourceOpen}
              />
              {fields.sourceOpen && (
                <Notice tone="warning" className="mt-3">
                  請先套用或取消 HTML 編輯，再儲存。
                </Notice>
              )}
            </SectionCard>
            <SectionCard title="英文版本" description="英文網站使用的內容；沒填的欄位會顯示中文。">
              <EnglishProfileFields
                idPrefix="member"
                draft={fields.draft}
                onChange={fields.setDraft}
                disabled={busy || account.busy}
                bioLabelId="member-bio-en-label"
                bioEditor={
                  <ContentEditor
                    key={item ? `${item.id}:${item.version}:en` : "new:en"}
                    value={fields.draft.bioHtmlEn}
                    onChange={(bioHtmlEn) =>
                      fields.setDraft((previous) => ({ ...previous, bioHtmlEn }))
                    }
                    disabled={busy || account.busy}
                    onSourceModeChange={fields.setSourceOpen}
                    labelledBy="member-bio-en-label"
                  />
                }
              />
            </SectionCard>
            <SectionCard title="聯絡與研究資訊" description="只填寫成員願意公開的資訊。">
              <ProfileContactFields
                idPrefix="member"
                draft={fields.draft}
                onChange={fields.setDraft}
                disabled={busy || account.busy}
              />
            </SectionCard>
            {item && (
              <SectionCard
                title="公開成果與文章"
                description="依成果作者關聯及文章建立紀錄自動彙整。"
              >
                <MemberWorks item={item} />
              </SectionCard>
            )}
          </div>

          <aside className="grid content-start gap-6">
            {item && <AccountBinding admin={admin} />}
            <div className="hidden lg:block">
              <ProfilePreview
                displayName={fields.displayName}
                title={fields.title}
                draft={fields.draft}
              />
            </div>
            {item && (
              <Collapsible className="rounded-xl border border-border bg-card px-5 py-4">
                <CollapsibleTrigger className="flex w-full items-center justify-between text-sm font-medium">
                  <span className="flex items-center gap-2">
                    <History className="size-4 text-muted-foreground" />
                    操作紀錄
                  </span>
                  <span className="text-xs text-muted-foreground">{item.history.length} 筆</span>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <ol className="mt-4 grid gap-3 border-l border-border pl-4">
                    {item.history.map((event, index) => (
                      <li key={`${event.version}:${index}`} className="text-[13px]">
                        <strong className="font-medium">
                          {historyNames[event.action] ?? "更新"}
                        </strong>
                        <span className="text-muted-foreground"> · 版本 {event.version}</span>
                        <time
                          dateTime={event.createdAt}
                          className="block text-xs text-muted-foreground"
                        >
                          {formatTaipei(event.createdAt)}
                          （台灣時間）
                        </time>
                      </li>
                    ))}
                  </ol>
                </CollapsibleContent>
              </Collapsible>
            )}
          </aside>
        </div>
        <AnimatePresence>
          {dirty && item && (
            <motion.div
              initial={reduced ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl bg-foreground px-4 py-2.5 text-sm text-background shadow-float lg:bottom-6"
            >
              <span>有尚未儲存的變更</span>
              <Button
                type="submit"
                size="sm"
                disabled={saveDisabled}
                className="bg-marker text-foreground hover:bg-marker/85"
              >
                儲存
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </form>
      <form id="member-account-search" hidden onSubmit={(event) => void account.search(event)} />
    </Page>
  );
}

function AccountBinding({ admin }: { admin: MemberAdmin }) {
  const { item, busy, dirty, account } = admin;
  if (!item) return null;
  const locked = busy || account.busy;
  return (
    <SectionCard
      title="帳號綁定"
      description={item.accountLinked ? "已綁定單一入口帳號" : "尚未綁定帳號"}
      actions={
        <span
          className={cn(
            "grid size-8 place-items-center rounded-full",
            item.accountLinked ? "bg-success-soft text-success" : "bg-muted text-muted-foreground",
          )}
        >
          {item.accountLinked ? <Link2 className="size-4" /> : <Link2Off className="size-4" />}
        </span>
      }
    >
      {dirty && (
        <Notice tone="warning" className="mb-3">
          請先儲存成員資料，再變更帳號綁定。
        </Notice>
      )}
      {item.accountLinked ? (
        <Button
          type="button"
          variant="outline"
          className="w-full text-destructive hover:text-destructive"
          disabled={locked || dirty}
          onClick={() => void account.bind(null)}
        >
          <Link2Off />
          解除綁定
        </Button>
      ) : (
        <div className="grid gap-3">
          {/* Inputs belong to the separate search form via the form attribute. */}
          <div className="grid gap-1.5">
            <Label htmlFor="member-account-query">搜尋單一入口帳號</Label>
            <div className="flex gap-2">
              <Input
                id="member-account-query"
                type="search"
                form="member-account-search"
                value={account.query}
                maxLength={100}
                minLength={2}
                required
                disabled={locked}
                placeholder="帳號、姓名或 Email"
                onChange={(event) => account.setQuery(event.target.value)}
              />
              <Button
                type="submit"
                form="member-account-search"
                variant="outline"
                disabled={locked || account.query.trim().length < 2}
              >
                {account.busy ? <Loader2 className="animate-spin" /> : <Search />}
                <span className="sr-only sm:not-sr-only">搜尋</span>
              </Button>
            </div>
          </div>
          {account.results?.state === "ready" ? (
            account.results.items.length ? (
              <fieldset disabled={locked} className="grid gap-2">
                <legend className="mb-2 text-xs text-muted-foreground">選擇要綁定的帳號</legend>
                <RadioGroup value={account.selected} onValueChange={account.setSelected}>
                  {account.results.items.map((candidate) => (
                    <label
                      key={candidate.subject}
                      htmlFor={`member-account-${candidate.subject}`}
                      className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2 has-data-[state=checked]:border-primary/40 has-data-[state=checked]:bg-accent/50"
                    >
                      <RadioGroupItem
                        id={`member-account-${candidate.subject}`}
                        value={candidate.subject}
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">
                          {candidate.displayName || candidate.username}
                        </span>
                        <small className="block truncate text-xs text-muted-foreground">
                          {candidate.username} · {candidate.email}
                        </small>
                      </span>
                    </label>
                  ))}
                </RadioGroup>
              </fieldset>
            ) : (
              <p className="text-sm text-muted-foreground">沒有可綁定的帳號。</p>
            )
          ) : (
            account.results && (
              <p role="alert" className="text-sm text-destructive">
                {account.results.state === "FORBIDDEN"
                  ? memberMessages.FORBIDDEN
                  : "帳號搜尋暫時無法使用，請稍後再試。"}
              </p>
            )
          )}
          <Button
            type="button"
            disabled={locked || dirty || !account.selected}
            onClick={() => void account.bind(account.selected)}
          >
            <Link2 />
            綁定所選帳號
          </Button>
        </div>
      )}
    </SectionCard>
  );
}
