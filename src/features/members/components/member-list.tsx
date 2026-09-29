import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  ChevronRight,
  Copy,
  Globe2,
  Link2,
  Link2Off,
  Loader2,
  PenLine,
  Plus,
  Search,
  Users,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { EmptyState, Notice, Page, PageHeader } from "@/features/workspace/components/page-layout";
import { CardItem, cardClass, FilterDock } from "@/features/workspace/components/list-toolbar";
import { MemberAvatar } from "@/features/workspace/components/member-avatar";
import { type MemberAdmin } from "@/features/members/hooks/use-member-admin";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";

export type MemberTab = "accounts" | "public";

const tabs: { value: MemberTab; label: string }[] = [
  { value: "accounts", label: "帳號管理" },
  { value: "public", label: "公開頁面" },
];

const profilePath = (id: string) => `/zh/members/${id}`;

/** Two pages under 成員與帳號: who has an account, and who appears on the public site. */
function PageTabs({ current }: { current: MemberTab }) {
  const reduced = useReducedMotion();
  return (
    <nav aria-label="成員與帳號" className="flex gap-1 rounded-full bg-muted p-1">
      {tabs.map((tab) => {
        const active = tab.value === current;
        return (
          <Link
            key={tab.value}
            to="/workspace/members"
            search={tab.value === "public" ? { tab: "public" } : {}}
            replace
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex h-9 flex-1 items-center justify-center rounded-full px-4 text-sm font-medium transition-colors sm:flex-none",
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {active && (
              <motion.span
                layoutId="member-tab"
                transition={
                  reduced ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 40 }
                }
                className="absolute inset-0 rounded-full bg-card shadow-soft"
                aria-hidden
              />
            )}
            <span className="relative">{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function MemberList({ admin, tab }: { admin: MemberAdmin; tab: MemberTab }) {
  const { listing, filters, actions, loading, busy, error } = admin;
  const [searchOpen, setSearchOpen] = useState(false);
  const items = listing.state === "ready" ? listing.items : [];
  const searching = Boolean(filters.applied.query);
  const search = (query = filters.query) => void actions.loadFirst({ query, visibility: "all" });

  let body: ReactNode;
  if (items.length === 0 && loading)
    body = (
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((key) => (
          <Skeleton key={key} className="h-24 rounded-2xl" />
        ))}
      </div>
    );
  else if (items.length === 0)
    body = (
      <EmptyState
        icon={<Users />}
        title={searching ? "找不到符合的成員" : "還沒有成員"}
        description={searching ? "換個關鍵字試試。" : "新增成員後，可以再綁定帳號與設定公開頁。"}
      />
    );
  else body = tab === "public" ? <PublicDirectory admin={admin} /> : <AccountList admin={admin} />;

  return (
    <Page className="max-lg:pt-0 max-lg:pb-40">
      <PageHeader
        title="成員與帳號"
        description="管理成員的登入帳號，以及誰出現在公開網站。"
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
        <div className="min-w-0 flex-1 sm:flex-none">
          <PageTabs current={tab} />
        </div>
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          aria-label="搜尋成員"
          className={cn(
            "grid size-10 shrink-0 place-items-center rounded-full border border-border bg-card lg:hidden",
            searching && "border-primary/40 text-primary",
          )}
        >
          <Search className="size-4" />
        </button>
        <form
          className="relative ml-auto w-64 min-w-0 max-lg:hidden"
          onSubmit={(event) => {
            event.preventDefault();
            search();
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
      <div className={cn("transition-opacity", loading && "opacity-60")} aria-busy={loading}>
        {body}
      </div>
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
        onSubmit={() => search()}
        placeholder="姓名或職稱"
        searchLabel="搜尋姓名或職稱"
        filtered={searching}
        onClear={() => {
          filters.setQuery("");
          search("");
        }}
        create={{ label: "新增成員", onClick: () => void actions.create(), disabled: busy }}
      />
    </Page>
  );
}

/** Everyone, with whether they can sign in; opening a card edits the member. */
function AccountList({ admin }: { admin: MemberAdmin }) {
  const { listing, actions, loading, busy } = admin;
  const items = listing.state === "ready" ? listing.items : [];
  const linked = items.filter((entry) => entry.accountLinked).length;
  return (
    <>
      <p className="mb-3 px-1 text-[13px] text-muted-foreground">
        {linked} 位已綁定帳號，可以登入編輯自己的個人頁；{items.length - linked} 位尚未綁定。
      </p>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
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
                <span
                  className={cn(
                    "mt-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                    entry.accountLinked
                      ? "bg-success-soft text-success"
                      : "border border-border text-muted-foreground",
                  )}
                >
                  {entry.accountLinked ? (
                    <Link2 className="size-3" aria-hidden />
                  ) : (
                    <Link2Off className="size-3" aria-hidden />
                  )}
                  {entry.accountLinked ? "已綁定帳號" : "未綁定帳號"}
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
    </>
  );
}

/**
 * The public member directory: who appears on the site, switched right on the row, with
 * quick links to each profile page.
 */
function PublicDirectory({ admin }: { admin: MemberAdmin }) {
  const { listing, actions, toggling, busy } = admin;
  const items = listing.state === "ready" ? listing.items : [];
  const groups = [
    { title: "公開中", entries: items.filter((entry) => entry.isListed) },
    { title: "不公開", entries: items.filter((entry) => !entry.isListed) },
  ];

  async function copy(id: string) {
    try {
      await navigator.clipboard.writeText(new URL(profilePath(id), window.location.origin).href);
      toast.success("已複製個人頁連結");
    } catch {
      toast.error("無法複製連結");
    }
  }

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 shadow-soft">
        <p className="min-w-0 text-sm text-muted-foreground">
          公開的成員會出現在成員名錄，並有自己的個人頁；不公開則兩者都不顯示。
        </p>
        <a
          href="/zh/members"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-primary hover:underline"
        >
          <Globe2 className="size-4" aria-hidden />
          查看成員名錄
          <ArrowUpRight className="size-3.5" aria-hidden />
        </a>
      </div>
      {groups.map((group) =>
        group.entries.length === 0 ? null : (
          <section key={group.title} className="mb-6" aria-label={group.title}>
            <h2 className="mb-2 px-1 text-[13px] font-medium text-muted-foreground">
              {group.title} · {group.entries.length}
            </h2>
            <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
              {group.entries.map((entry) => (
                <motion.li
                  key={entry.id}
                  layout="position"
                  className="flex flex-wrap items-center gap-x-3.5 gap-y-2 px-4 py-3"
                >
                  <MemberAvatar
                    memberId={entry.id}
                    name={entry.displayName}
                    hasPhoto={Boolean(entry.avatarUpdatedAt)}
                    className="size-10 text-sm"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{entry.displayName}</span>
                    <span className="block truncate text-[13px] text-muted-foreground">
                      {entry.title || "未填職稱"}
                    </span>
                  </span>
                  <span className="flex items-center gap-1 max-sm:order-last max-sm:w-full max-sm:pl-[3.375rem]">
                    {entry.isListed && (
                      <>
                        <Button variant="ghost" size="sm" className="rounded-full" asChild>
                          <a href={profilePath(entry.id)} target="_blank" rel="noopener noreferrer">
                            <ArrowUpRight />
                            個人頁
                          </a>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="rounded-full"
                          onClick={() => void copy(entry.id)}
                          aria-label={`複製${entry.displayName}的個人頁連結`}
                        >
                          <Copy />
                          <span className="max-sm:hidden">複製連結</span>
                        </Button>
                      </>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="rounded-full"
                      disabled={busy}
                      onClick={() => void actions.openMember(entry.id)}
                    >
                      <PenLine />
                      編輯內容
                    </Button>
                  </span>
                  <span className="flex items-center gap-2">
                    {toggling === entry.id && (
                      <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />
                    )}
                    <Switch
                      checked={entry.isListed}
                      disabled={toggling !== null || busy}
                      onCheckedChange={(next) => void actions.setListed(entry.id, next)}
                      aria-label={`${entry.displayName}公開顯示`}
                    />
                  </span>
                </motion.li>
              ))}
            </ul>
          </section>
        ),
      )}
    </>
  );
}
