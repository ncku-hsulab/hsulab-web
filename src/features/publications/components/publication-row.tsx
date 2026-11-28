import { ArrowUpRight, Link2, Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import { MemberAvatar } from "@/features/workspace/components/member-avatar";
import { StatusBadge } from "@/features/workspace/components/status-badge";
import {
  typeLabels,
  type PublicationAdmin,
} from "@/features/publications/hooks/use-publication-admin";
import { outputPagePath } from "@/features/publications/lib/output-links";
import { hasLevel } from "@/features/auth/lib/website-level";
import { PublicationDeletion } from "./publication-deletion";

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
 * The whole byline in order, as the public pages print it: lab members linked to a website
 * profile carry their avatar (their photo when they have one); external names stay plain. Each name is its own
 * flex item centred on one line, and its comma stays with it, so wrapping never strands a comma
 * under the next avatar.
 */
function AuthorLine({ authors, query }: { authors: ListedAuthor[]; query: string }) {
  if (!authors.length) return <p className="text-[13px] text-muted-foreground/80">尚未加入作者</p>;
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] leading-5 text-muted-foreground sm:text-sm">
      <span className="sr-only">作者：</span>
      {authors.map((author, index) => {
        const comma = index < authors.length - 1 && <span aria-hidden>,</span>;
        return author.memberId ? (
          <span
            key={`${author.memberId}-${index}`}
            className="inline-flex h-5 max-w-full min-w-0 items-center gap-1.5"
          >
            {/* Same height as the line, so the circle and the name share one centre. */}
            <MemberAvatar
              memberId={author.memberId}
              name={author.name}
              hasPhoto={author.hasPhoto}
              className="size-5 text-[10px] leading-none"
            />
            <span className="min-w-0 truncate leading-5">
              <span className="font-medium text-foreground">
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
    </p>
  );
}

/**
 * One output in the workspace list: what it is, its title and full byline, then its state
 * and quick actions. The title opens the editor; the author chip opens it at the author list.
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
  // Searching a name that is not linked yet is the usual reason to be here; name that author.
  const sought = unlinked.find((author) => matches(author.name, query));
  const disabled = busy || loading;
  return (
    // Each output is its own card, always on the card surface; spacing separates them, and
    // hover only lifts the shadow a little. No borders or rules.
    <article className="group relative rounded-2xl bg-card px-4 py-4 shadow-soft transition-shadow duration-200 hover:shadow-[0_6px_18px_-8px_rgb(25_28_24/0.16),0_1px_2px_rgb(25_28_24/0.05)] max-sm:-mx-1.5 sm:px-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="mb-1 flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
            <span className="font-mono tabular-nums">{entry.year}</span>
            <span aria-hidden>·</span>
            <span className="shrink-0">{typeLabels[entry.type]}</span>
            {entry.venue && (
              <>
                <span aria-hidden>·</span>
                <span className="min-w-0 truncate" title={entry.venue}>
                  <Highlight text={entry.venue} query={query} />
                </span>
              </>
            )}
          </p>
          <h3 className="mb-1.5 text-[15px] leading-snug font-semibold text-pretty sm:text-base">
            <button
              type="button"
              disabled={disabled}
              onClick={() => void actions.openItem(entry.id)}
              // The whole row opens the editor; controls below sit above this layer.
              className="text-left outline-none after:absolute after:inset-0 after:rounded-[inherit] group-hover:text-primary focus-visible:after:ring-2 focus-visible:after:ring-ring disabled:cursor-wait"
            >
              <Highlight text={entry.title} query={query} />
            </button>
          </h3>
          <AuthorLine authors={entry.authors} query={query} />
        </div>
        <div className="relative z-10 -mt-1 -mr-2 flex shrink-0 items-center gap-1">
          <StatusBadge status={entry.status} className="max-sm:hidden" />
          <PublicationDeletion
            label={entry.title}
            id={entry.id}
            onComplete={actions.afterDeletion}
          />
        </div>
      </div>

      <div className="relative z-10 mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-muted-foreground">
        <StatusBadge status={entry.status} className="sm:hidden" />
        {editor ? (
          <span className="flex items-center gap-2">
            <Switch
              id={`showcase-${entry.id}`}
              checked={entry.showcased}
              disabled={switching.has(entry.id) || loading}
              onCheckedChange={(next) => void actions.changeShowcase(entry, next)}
            />
            <label htmlFor={`showcase-${entry.id}`} className="cursor-pointer select-none">
              收錄至公開成果
              {entry.showcased && entry.status === "DRAFT" && (
                <span className="text-muted-foreground/80"> · 發布後顯示</span>
              )}
            </label>
            {switching.has(entry.id) && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
          </span>
        ) : (
          <span>{entry.showcased ? "已收錄至公開成果" : "只在作者的成員頁"}</span>
        )}
        {unlinked.length > 0 && (
          // External coauthors are normal, so the plain action stays quiet; it only stands
          // out when the search names an author who is not linked yet.
          <button
            type="button"
            disabled={disabled}
            onClick={() => void actions.openItem(entry.id, "authors")}
            className={cn(
              "inline-flex min-h-8 items-center gap-1.5 rounded-full text-[13px] transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-wait pointer-coarse:min-h-10",
              sought
                ? "bg-marker px-3 font-medium text-foreground hover:bg-primary hover:text-primary-foreground"
                : "px-1 hover:text-foreground",
            )}
          >
            <Link2 className="size-3.5" aria-hidden />
            {sought ? (
              <span className="max-w-[14rem] truncate">把「{sought.name}」關聯到成員</span>
            ) : (
              <span>關聯作者到成員</span>
            )}
          </button>
        )}
        {entry.status === "PUBLISHED" && (
          <a
            href={`/zh${outputPagePath(entry.slug)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-8 items-center gap-1 rounded-full px-1 underline-offset-4 hover:text-foreground hover:underline max-sm:ml-auto"
          >
            公開頁
            <ArrowUpRight className="size-3.5" aria-hidden />
            <span className="sr-only">（新分頁）</span>
          </a>
        )}
      </div>
    </article>
  );
}
