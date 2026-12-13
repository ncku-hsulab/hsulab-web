import { matches, previewAuthors } from "../lib/list-layout";
import type { ReactNode } from "react";
import { NavigationRow } from "@ncku-hsulab/ui/list";
import { Chip } from "@ncku-hsulab/ui/resource-list";
import { StatusBadge } from "@ncku-hsulab/ui/status-badge";
import { SwipeRow, type SwipeAction } from "@ncku-hsulab/ui/swipe-row";
import { MemberAvatar } from "@/features/workspace/components/member-avatar";
import {
  typeLabels,
  type PublicationAdmin,
} from "@/features/publications/hooks/use-publication-admin";
import { hasLevel } from "@/features/auth/lib/website-level";
import { usePublicationDeletion } from "./publication-deletion";

type Listing = Extract<PublicationAdmin["listing"], { state: "ready" }>;
export type ListedPublication = Listing["items"][number];
type ListedAuthor = ListedPublication["authors"][number];

/** Splits `text` around case-insensitive matches of `query`, marking the matches. */
export function Highlight({ text, query }: { text: string; query: string }) {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return text;
  const haystack = text.toLocaleLowerCase();
  const parts: ReactNode[] = [];
  let from = 0;
  for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, from)) {
    if (at > from) parts.push(text.slice(from, at));
    parts.push(
      <mark key={at} className="rounded-[3px] bg-marker/70 px-px text-inherit">
        {text.slice(at, at + needle.length)}
      </mark>,
    );
    from = at + needle.length;
  }
  if (from < text.length) parts.push(text.slice(from));
  return <>{parts}</>;
}

function authorsBlock(authors: ListedAuthor[], query: string) {
  if (!authors.length) return <span>尚未加入作者</span>;
  return (
    <>
      <AuthorLine
        authors={authors}
        query={query}
        limit={2}
        className="flex min-w-0 items-center gap-3 @md:hidden"
      />
      <AuthorLine
        authors={authors}
        query={query}
        limit={4}
        className="hidden min-w-0 items-center gap-4 @md:flex"
      />
    </>
  );
}

function AuthorLine({
  authors,
  query,
  limit,
  className,
}: {
  authors: ListedAuthor[];
  query: string;
  limit: number;
  className: string;
}) {
  const visible = previewAuthors(authors, query, limit);
  const remaining = authors.length - visible.length;
  return (
    <span className={className} title={authors.map((a) => a.name).join(", ")}>
      <span className="sr-only">作者：{authors.map((a) => a.name).join("、")}</span>
      {visible.map((author, index) => (
        <span key={index} aria-hidden className="inline-flex min-w-0 items-center gap-1.5">
          {author.memberId && (
            <MemberAvatar
              memberId={author.memberId}
              name={author.name}
              hasPhoto={author.hasPhoto}
              className="size-5 text-[10px] leading-none"
            />
          )}
          <span className="truncate">
            <Highlight text={author.name} query={query} />
          </span>
        </span>
      ))}
      {remaining > 0 && (
        <span
          aria-hidden
          className="shrink-0 whitespace-nowrap text-xs tabular-nums text-muted-foreground"
        >
          另 {remaining} 位
        </span>
      )}
    </span>
  );
}

/**
 * One output in the workspace list (DESIGN.md §3): its title, then year · type · venue and the
 * byline. The row opens the editor; a search that names an author not linked yet opens it at
 * the author list. Swiping (or the trash button on hover) deletes after the impact review;
 * editors also swipe to 收錄 / 取消收錄.
 */
export function PublicationRow({
  entry,
  admin,
  showYear = true,
}: {
  entry: ListedPublication;
  showYear?: boolean;
  admin: PublicationAdmin;
}) {
  const { actions, busy, loading, switching, viewer, filters } = admin;
  const editor = hasLevel(viewer?.level, "editor");
  const query = filters.applied.query;
  const unlinked = entry.authors.filter((author) => !author.memberId);
  // Searching a name that is not linked yet is the usual reason to be here.
  const sought = unlinked.find((author) => matches(author.name, query));
  const deletion = usePublicationDeletion(entry.id, actions.afterDeletion);
  const meta = [entry.year, typeLabels[entry.type], entry.venue].filter(Boolean).join(" · ");
  const swipeActions: SwipeAction[] = [];
  if (editor && !switching.has(entry.id))
    swipeActions.push({
      label: entry.showcased ? "取消收錄" : "收錄",
      onAction: () => void actions.changeShowcase(entry, !entry.showcased),
      className: "bg-(--link)",
    });
  if (unlinked.length > 0)
    swipeActions.push({
      label: "關聯作者",
      onAction: () => void actions.openItem(entry.id, "authors"),
    });

  return (
    <>
      <SwipeRow
        name={`成果：${entry.title}`}
        actions={swipeActions}
        inset={16}
        // Deleting reviews what goes with it first; the row stays while it asks, a cancelled
        // review keeps it, and it leaves only once the publication is gone.
        confirmDelete={deletion.confirm}
        onDelete={actions.afterDeletion}
      >
        <NavigationRow
          as="div"
          href={`/workspace/publications?edit=${encodeURIComponent(entry.id)}`}
          onNavigate={() => void actions.openItem(entry.id, sought ? "authors" : null)}
          disabled={busy || loading}
          busy={switching.has(entry.id)}
          title={
            <span title={entry.title} className="font-medium leading-snug">
              <Highlight text={entry.title} query={query} />
            </span>
          }
          badges={
            <span className="@container grid min-w-0 basis-full gap-1.5 pb-1 text-[13px] font-normal leading-5 text-muted-foreground">
              <span
                className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 @md:flex-nowrap"
                title={meta}
              >
                <span className="shrink-0 tabular-nums">
                  {showYear && <>{entry.year} · </>}
                  {typeLabels[entry.type]}
                </span>
                {entry.venue && (
                  <span className="order-last min-w-0 basis-full truncate @md:order-none @md:basis-auto @md:border-l @md:border-border @md:pl-2">
                    <Highlight text={entry.venue} query={query} />
                  </span>
                )}
                {(entry.status === "DRAFT" || entry.showcased) && (
                  <span className="ml-auto inline-flex shrink-0 items-center gap-1">
                    {entry.status === "DRAFT" && <StatusBadge label="草稿" tone="neutral" />}
                    {entry.showcased && <Chip label="已收錄" tone="info" />}
                  </span>
                )}
              </span>
              {sought ? (
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate">
                    <Highlight text={sought.name} query={query} />
                  </span>
                  <span className="shrink-0 text-link">尚未關聯成員</span>
                </span>
              ) : (
                authorsBlock(entry.authors, query)
              )}
            </span>
          }
        />
      </SwipeRow>
      {/* Outside the row: the review's taps must not reach the row's swipe handlers. */}
      {deletion.dialogs}
    </>
  );
}
