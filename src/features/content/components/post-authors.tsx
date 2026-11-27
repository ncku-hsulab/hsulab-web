import { useI18n } from "@/lib/i18n/use-i18n";
import { Monogram } from "@/features/members/components/monogram";
import { memberPagePath } from "@/features/members/lib/member-links";
import { Post } from "@/features/content/lib/post-view";

/** Overlapping initials and the names, linked when the member has a public page. */
export function Authors({
  authors,
  compact = false,
}: {
  authors: Post["authors"];
  compact?: boolean;
}) {
  const { path } = useI18n();
  if (!authors.length) return null;
  return (
    <span className={compact ? "post-authors post-authors--compact" : "post-authors"}>
      <span className="post-authors__faces" aria-hidden="true">
        {authors.slice(0, 3).map((author, index) => (
          <Monogram
            key={`${author.name}-${index}`}
            name={author.name}
            size="sm"
            tip={author.name}
            src={author.avatarUrl}
          />
        ))}
      </span>
      <span className={compact ? "sr-only" : "post-authors__names"}>
        {authors.map((author, index) => (
          <span key={`${author.name}-${index}`}>
            {index > 0 && ", "}
            {author.memberSlug && !compact ? (
              <a href={path(memberPagePath(author.memberSlug))}>{author.name}</a>
            ) : (
              author.name
            )}
          </span>
        ))}
      </span>
    </span>
  );
}
