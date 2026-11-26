import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n/use-i18n";
import { getPostEditAccess } from "@/features/content/server/content-access.functions";
import { Kind } from "@/features/content/lib/post-view";

/** For whoever may edit this post (editors, or a member who authors it): a workspace shortcut. */
export function EditShortcut({ kind, id }: { kind: Kind; id: string }) {
  const { t } = useI18n();
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    let active = true;
    void getPostEditAccess({ data: { kind, id } })
      .then((editable) => {
        if (active) setAllowed(editable);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [kind, id]);
  if (!allowed) return null;
  return (
    <a
      className="edit-shortcut"
      href={`/workspace/content?kind=${kind}&id=${encodeURIComponent(id)}`}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path
          d="M4 13.5V16h2.5l7.4-7.4-2.5-2.5L4 13.5Zm11.8-6.8a.7.7 0 0 0 0-1l-1.5-1.5a.7.7 0 0 0-1 0l-1.2 1.2 2.5 2.5 1.2-1.2Z"
          fill="currentColor"
        />
      </svg>
      {t.posts.edit}
    </a>
  );
}
