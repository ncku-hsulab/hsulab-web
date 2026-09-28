import { createFileRoute, getRouteApi, redirect } from "@tanstack/react-router";
import {
  AtSign,
  BookOpenText,
  Camera,
  ChevronRight,
  FileText,
  History,
  IdCard,
  Languages,
  Link2,
  Link2Off,
  Loader2,
  Plus,
  Search,
  Users,
} from "lucide-react";
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { getAdminMembers } from "@/features/members/server/member-admin.functions";
import { getPublicAuthStatus } from "@/features/auth/public-auth.functions";
import { ContentEditor } from "@/features/rich-text/content-editor";
import { PhotoEditor } from "@/features/members/admin/photo-editor";
import { requireWorkspaceAccess } from "@/features/auth/workspace-access";
import { EmptyState, ErrorState, Notice, Page, PageHeader } from "@/features/workspace/shell/page";
import {
  SectionWorkspace,
  type WorkspaceSection,
} from "@/features/workspace/shell/section-workspace";
import { CardItem, cardClass, FilterDock, FilterTabs } from "@/features/workspace/ui/list-toolbar";
import { MemberAvatar } from "@/features/workspace/ui/member-avatar";
import {
  MemberWorks,
  EnglishProfileFields,
  ProfileContactFields,
  ProfileHero,
  ProfilePreview,
} from "@/features/members/admin/profile-parts";
import {
  memberMessages,
  useMemberAdmin,
  type MemberAdmin,
  type Visibility,
} from "@/features/members/admin/use-member-admin";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Switch } from "@/shared/ui/switch";
import { Skeleton } from "@/shared/ui/skeleton";
import { RadioGroup, RadioGroupItem } from "@/shared/ui/radio-group";
import { formatTaipei } from "@/features/workspace/ui/format-date";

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
  const [searchOpen, setSearchOpen] = useState(false);
  const items = listing.state === "ready" ? listing.items : [];
  const filtered = Boolean(filters.applied.query) || filters.applied.visibility !== "all";
  const load = (next: Partial<{ query: string; visibility: Visibility }>) =>
    void actions.loadFirst({ query: filters.query, visibility: filters.visibility, ...next });
  return (
    <Page className="max-lg:pt-0 max-lg:pb-40">
      <PageHeader
        eyebrow="系統"
        title="成員與帳號"
        description="成員檔案可以先建立，之後再綁定單一入口帳號。隱藏名錄不會刪除既有論文的作者署名。"
        className="max-lg:mb-0"
        actions={
          <Button
            className="rounded-full max-lg:hidden"
            onClick={() => void actions.create()}
            disabled={busy}
          >
            <Plus />
            新增成員
          </Button>
        }
      />
      <div className="sticky top-14 z-20 -mx-4 mb-4 flex items-center gap-3 bg-background/90 px-4 py-2.5 backdrop-blur-md sm:-mx-6 sm:px-6 lg:top-0 lg:-mx-10 lg:border-b lg:border-border/60 lg:px-10">
        <FilterTabs
          label="公開狀態"
          className="min-w-0 flex-1"
          value={filters.visibility}
          options={visibilityOptions}
          onChange={(next) => {
            filters.setVisibility(next);
            load({ visibility: next });
          }}
          onSearch={() => setSearchOpen(true)}
          filtered={Boolean(filters.applied.query)}
        />
        <form
          className="relative w-64 min-w-0 max-lg:hidden"
          onSubmit={(event) => {
            event.preventDefault();
            load({});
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
            className="h-10 rounded-full bg-card pl-9"
          />
        </form>
      </div>
      {error && (
        <Notice tone="error" className="mb-4">
          {error}
        </Notice>
      )}
      <output aria-live="polite" className="sr-only">
        {loading ? "正在更新…" : `已載入 ${items.length} 位`}
      </output>
      {items.length === 0 && loading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-24 rounded-2xl" />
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
            "grid gap-3 transition-opacity sm:grid-cols-2 xl:grid-cols-3",
            loading && "opacity-60",
          )}
        >
          {items.map((entry, index) => (
            <CardItem key={entry.id} index={index}>
              <button
                type="button"
                disabled={busy || loading}
                onClick={() => void actions.openMember(entry.id)}
                className={cn(cardClass, "flex-row items-center gap-3.5")}
              >
                <MemberAvatar
                  memberId={entry.id}
                  name={entry.displayName}
                  hasPhoto={Boolean(entry.avatarUpdatedAt)}
                  className="size-12 text-base ring-2 ring-card transition-transform duration-300 group-hover:scale-105"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold group-hover:text-primary">
                    {entry.displayName}
                  </span>
                  <span className="block truncate text-[13px] text-muted-foreground">
                    {entry.title || "未填職稱"}
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-medium",
                        entry.isListed
                          ? "bg-success-soft text-success"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {entry.isListed ? "公開名錄" : "不顯示"}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">
                      {entry.accountLinked ? (
                        <Link2 className="size-3" aria-hidden />
                      ) : (
                        <Link2Off className="size-3" aria-hidden />
                      )}
                      {entry.accountLinked ? "已綁定帳號" : "未綁定"}
                    </span>
                  </span>
                </span>
                <ChevronRight
                  className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                  aria-hidden
                />
              </button>
            </CardItem>
          ))}
        </ul>
      )}
      {listing.state === "ready" && listing.nextCursor && (
        <div className="mt-5 flex justify-center">
          <Button
            variant="outline"
            className="rounded-full"
            disabled={loading}
            onClick={() => void actions.loadMore()}
          >
            {loading && <Loader2 className="animate-spin" />}
            載入更多
          </Button>
        </div>
      )}
      <FilterDock
        open={searchOpen}
        onOpenChange={setSearchOpen}
        title="搜尋成員"
        summary={loading ? "更新中…" : `${items.length} 位`}
        query={filters.query}
        onQueryChange={filters.setQuery}
        onSubmit={() => load({})}
        placeholder="姓名或職稱"
        searchLabel="搜尋姓名或職稱"
        filtered={Boolean(filters.applied.query)}
        onClear={() => {
          filters.setQuery("");
          load({ query: "" });
        }}
        create={{ label: "新增成員", onClick: () => void actions.create(), disabled: busy }}
      />
    </Page>
  );
}

function MemberEditor({ admin }: { admin: MemberAdmin }) {
  const { item, mode, fields, busy, dirty, error, actions, account } = admin;
  const reduced = useReducedMotion();
  const saveDisabled = busy || account.busy || fields.sourceOpen || Boolean(item && !dirty);
  const locked = busy || account.busy;
  const sections: WorkspaceSection[] = [
    {
      id: "basics",
      group: "個人資料",
      label: "基本資料",
      icon: IdCard,
      description: "姓名、職稱與是否顯示在公開名錄。",
      content: (
        <div className="grid gap-4">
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
            className="flex min-h-14 items-center justify-between gap-4 rounded-2xl border border-border bg-card px-4 py-3"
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
        </div>
      ),
    },
    ...(item
      ? [
          {
            id: "photos",
            group: "個人資料",
            label: "照片",
            icon: Camera,
            meta: item.avatarUpdatedAt ? "已上傳" : undefined,
            description: "上傳後立即生效，不需要按儲存。",
            content: (
              <PhotoEditor
                memberId={item.id}
                avatarUpdatedAt={item.avatarUpdatedAt}
                portraitUpdatedAt={item.portraitUpdatedAt}
                disabled={locked}
              />
            ),
          },
        ]
      : []),
    {
      id: "bio",
      group: "內容",
      label: "個人介紹",
      icon: FileText,
      description: "顯示在公開個人頁的主要內容。",
      content: (
        <>
          <span id="content-body-label" className="sr-only">
            成員介紹
          </span>
          <ContentEditor
            key={item ? `${item.id}:${item.version}` : "new"}
            value={fields.draft.bioHtml}
            onChange={(bioHtml) => fields.setDraft((previous) => ({ ...previous, bioHtml }))}
            disabled={locked}
            onSourceModeChange={fields.setSourceOpen}
          />
          {fields.sourceOpen && (
            <Notice tone="warning" className="mt-3">
              請先套用或取消 HTML 編輯，再儲存。
            </Notice>
          )}
        </>
      ),
    },
    {
      id: "english",
      group: "內容",
      label: "英文版本",
      icon: Languages,
      meta: fields.draft.displayNameEn || fields.draft.bioHtmlEn ? "已填" : undefined,
      description: "英文網站使用的內容；沒填的欄位會顯示中文。",
      content: (
        <EnglishProfileFields
          idPrefix="member"
          draft={fields.draft}
          onChange={fields.setDraft}
          disabled={locked}
          bioLabelId="member-bio-en-label"
          bioEditor={
            <ContentEditor
              key={item ? `${item.id}:${item.version}:en` : "new:en"}
              value={fields.draft.bioHtmlEn}
              onChange={(bioHtmlEn) => fields.setDraft((previous) => ({ ...previous, bioHtmlEn }))}
              disabled={locked}
              onSourceModeChange={fields.setSourceOpen}
              labelledBy="member-bio-en-label"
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
      description: "只填寫成員願意公開的資訊。",
      content: (
        <ProfileContactFields
          idPrefix="member"
          draft={fields.draft}
          onChange={fields.setDraft}
          disabled={locked}
        />
      ),
    },
    ...(item
      ? [
          {
            id: "works",
            group: "公開頁",
            label: "公開成果",
            icon: BookOpenText,
            meta: String(item.publications.length + item.posts.length),
            description: "依成果作者關聯及文章建立紀錄自動彙整。",
            content: <MemberWorks item={item} />,
          },
          {
            id: "account",
            group: "帳號",
            label: "帳號綁定",
            icon: item.accountLinked ? Link2 : Link2Off,
            meta: item.accountLinked ? "已綁定" : "未綁定",
            description: "連結單一入口帳號後，成員可以登入編輯自己的公開頁。",
            content: <AccountBinding admin={admin} />,
          },
          {
            id: "history",
            group: "帳號",
            label: "操作紀錄",
            icon: History,
            meta: `${item.history.length} 筆`,
            description: "最近的建立、更新與綁定紀錄。",
            content: (
              <ol className="grid gap-3 border-l border-border pl-4">
                {item.history.map((event, index) => (
                  <li key={`${event.version}:${index}`} className="text-[13px]">
                    <strong className="font-medium">{historyNames[event.action] ?? "更新"}</strong>
                    <span className="text-muted-foreground"> · 版本 {event.version}</span>
                    <time
                      dateTime={event.createdAt}
                      className="block text-xs text-muted-foreground"
                    >
                      {formatTaipei(event.createdAt)}（台灣時間）
                    </time>
                  </li>
                ))}
              </ol>
            ),
          },
        ]
      : []),
  ];
  return (
    <>
      <form onSubmit={(event) => void actions.save(event)}>
        <SectionWorkspace
          onBack={() => void actions.backToList()}
          backLabel="返回成員列表"
          title={mode === "create" ? "新增成員" : fields.displayName || "未命名成員"}
          subtitle={
            mode === "create" ? (
              "儲存後可上傳照片與綁定帳號"
            ) : (
              <span className={dirty ? "text-warning" : undefined}>
                {dirty ? "有尚未儲存的變更" : `版本 ${item?.version}`}
              </span>
            )
          }
          notice={error ? <Notice tone="error">{error}</Notice> : undefined}
          actions={
            <Button type="submit" size="sm" disabled={saveDisabled}>
              {busy && <Loader2 className="animate-spin" />}
              {mode === "create" ? "建立成員" : "儲存"}
            </Button>
          }
          hero={
            <ProfileHero
              memberId={item?.id}
              name={fields.displayName}
              title={fields.title}
              hasPhoto={Boolean(item?.avatarUpdatedAt)}
              listed={fields.isListed}
            />
          }
          preview={
            <ProfilePreview
              displayName={fields.displayName}
              title={fields.title}
              draft={fields.draft}
              memberId={item?.id}
              hasPhoto={Boolean(item?.avatarUpdatedAt)}
            />
          }
          previewTitle="個人頁預覽"
          sections={sections}
        />
        <AnimatePresence>
          {dirty && item && (
            <motion.div
              initial={reduced ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-x-3 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-full bg-foreground py-2 pr-2 pl-5 text-sm text-background shadow-float lg:bottom-6"
            >
              <span>有尚未儲存的變更</span>
              <Button
                type="submit"
                size="sm"
                disabled={saveDisabled}
                className="rounded-full bg-marker text-foreground hover:bg-marker/85"
              >
                儲存
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </form>
      <form id="member-account-search" hidden onSubmit={(event) => void account.search(event)} />
    </>
  );
}

function AccountBinding({ admin }: { admin: MemberAdmin }) {
  const { item, busy, dirty, account } = admin;
  if (!item) return null;
  const locked = busy || account.busy;
  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4">
        <span
          className={cn(
            "grid size-10 place-items-center rounded-full",
            item.accountLinked ? "bg-success-soft text-success" : "bg-muted text-muted-foreground",
          )}
        >
          {item.accountLinked ? <Link2 className="size-4" /> : <Link2Off className="size-4" />}
        </span>
        <span>
          <span className="block text-sm font-medium">
            {item.accountLinked ? "已綁定單一入口帳號" : "尚未綁定帳號"}
          </span>
          <span className="block text-xs text-muted-foreground">
            {item.accountLinked ? "成員可以登入並編輯自己的公開頁。" : "綁定後成員才能登入工作區。"}
          </span>
        </span>
      </div>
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
    </div>
  );
}
