import { useState } from "react";
import { cn } from "@/lib/utils";

/** The member's avatar from the photo route, falling back to the initial. */
export function MemberAvatar({
  memberId,
  name,
  hasPhoto,
  className,
}: {
  memberId?: string | null;
  name: string;
  hasPhoto?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const initial = (name.trim() || "?").slice(0, 1).toUpperCase();
  return (
    <span
      className={cn(
        "relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-primary text-sm font-semibold text-primary-foreground",
        className,
      )}
    >
      {memberId && hasPhoto && !failed ? (
        <img
          src={`/media/members/${memberId}/avatar`}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          // A server-rendered image can fail before hydration attaches onError.
          ref={(image) => {
            if (image?.complete && image.naturalWidth === 0) setFailed(true);
          }}
          className="size-full object-cover"
        />
      ) : (
        <span aria-hidden>{initial}</span>
      )}
    </span>
  );
}
