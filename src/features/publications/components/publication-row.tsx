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

const matches = (name: string, query: string) =>
  Boolean(query.trim()) && name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());

/**
 * The byline in order, as the public pages print it: lab members carry their avatar; external
 * names stay plain. Each name keeps its comma, so wrapping never strands one.
 */
function AuthorLine({ authors, query }: { authors: ListedAuthor[]; query: string }) {
  if (!authors.length) return <span>尚未加入作者</span>;
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
      <span className="sr-only">作者：</span>
      {authors.map((author, index) => {
        const comma = index < authors.length - 1 && <span aria-hidden>,</span>;
        return author.memberId ? (
          <span
            key={`${author.memberId}-${index}`}
            className="inline-flex h-5 max-w-full min-w-0 items-center gap-1.5"
          >
            <MemberAvatar
              memberId={author.memberId}
              name={author.name}
              hasPhoto={author.hasPhoto}
              className="size-5 text-[10px] leading-none"
            />
            <span className="min-w-0 truncate leading-5">
              <span className="text-foreground">
                <Highlight text={author.name} query={query} />
              </span>
              <span className="sr-only">（已關聯成員）</span>
              {comma}
            </span>
          </span>
        ) : (
          <span key={`${author.name}-${index}`} className="min-w-0 break-words">
            <Highlight text={author.name} query={query} />
            {comma}
          </span>
        );
      })}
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
}: {
  entry: ListedPublication;
  admin: PublicationAdmin;
}) {
  const { actions, busy, loading, switching, viewer, filters } = admin;
  const editor = hasLevel(viewer?.level, "editor");
  const query = filters.applied.query;
  const unlinked = entry.authors.filter((author) => !author.memberId);
  // Searching a name that is not linked yet is the usual reason to be here.
  const sought = unlinked.find((author) => matches(author.name, query));
  const deletion = usePublicationDeletion(entry.id, actions.afterDeletion);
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
          title={<Highlight text={entry.title} query={query} />}
          badges={
            <>
              {entry.status === "DRAFT" && <StatusBadge label="草稿" tone="neutral" />}
              {entry.showcased && <Chip label="已收錄" tone="info" />}
            </>
          }
          subtitle={
            <span className="grid gap-1">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="tabular-nums">{entry.year}</span>
                <span aria-hidden>·</span>
                <span className="shrink-0">{typeLabels[entry.type]}</span>
                {entry.venue && (
                  <>
                    <span aria-hidden>·</span>
                    <span className="min-w-0 truncate">
                      <Highlight text={entry.venue} query={query} />
                    </span>
                  </>
                )}
              </span>
              <AuthorLine authors={entry.authors} query={query} />
              {sought && <span className="text-(--link)">「{sought.name}」尚未關聯成員</span>}
            </span>
          }
        />
      </SwipeRow>
      {/* Outside the row: the review's taps must not reach the row's swipe handlers. */}
      {deletion.dialogs}
    </>
  );
}
