import { Tooltip } from "radix-ui";
import { useI18n } from "@/lib/i18n/use-i18n";
import { useEditAccess } from "@/features/auth/hooks/use-edit-access";
import type { EditTarget } from "@/features/auth/server/edit-access.functions";

/**
 * A small pencil to the workspace editor, for a signed-in viewer allowed to edit what this
 * page shows. The server HTML always holds just the empty slot, so every visitor gets the
 * same cacheable page; the slot keeps its width, so the pencil arriving moves nothing.
 *
 * `href` receives one answer per target and names the editor to open, or null.
 */
export function EditPencil({
  targets,
  href,
  className,
}: {
  targets: readonly EditTarget[];
  href: (allowed: readonly boolean[]) => string | null;
  className?: string;
}) {
  const { t } = useI18n();
  const allowed = useEditAccess(targets);
  const target = allowed ? href(allowed) : null;
  return (
    <span className={className ? `edit-slot ${className}` : "edit-slot"}>
      {target && (
        <Tooltip.Provider delayDuration={250}>
          <Tooltip.Root>
            <Tooltip.Trigger asChild>
              <a className="edit-pencil" href={target} aria-label={t.site.edit}>
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path
                    d="M4 13.5V16h2.5l7.4-7.4-2.5-2.5L4 13.5Zm11.8-6.8a.7.7 0 0 0 0-1l-1.5-1.5a.7.7 0 0 0-1 0l-1.2 1.2 2.5 2.5 1.2-1.2Z"
                    fill="currentColor"
                  />
                </svg>
              </a>
            </Tooltip.Trigger>
            <Tooltip.Portal>
              <Tooltip.Content className="edit-tip" side="bottom" sideOffset={6}>
                {t.site.edit}
              </Tooltip.Content>
            </Tooltip.Portal>
          </Tooltip.Root>
        </Tooltip.Provider>
      )}
    </span>
  );
}
