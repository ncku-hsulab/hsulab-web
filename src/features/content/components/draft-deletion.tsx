import type { ReactElement } from "react";
import {
  getDraftDeletion,
  changeAdminContent,
} from "@/features/content/server/content-admin.functions";
import { DeletionWizard } from "@/features/workspace/components/deletion-wizard";

export function DraftDeletion({
  kind,
  id,
  disabled,
  menu = true,
  trigger,
  label,
  onComplete,
}: {
  kind: "blog" | "news" | "page";
  id: string;
  disabled?: boolean;
  menu?: boolean;
  trigger?: ReactElement;
  label?: string;
  onComplete: () => void | Promise<void>;
}) {
  return (
    <DeletionWizard
      disabled={disabled}
      menu={menu}
      trigger={trigger}
      label={label}
      load={() => getDraftDeletion({ data: { kind, id } })}
      execute={(_, version, impactKey) =>
        changeAdminContent({
          data: { action: "delete", kind, id, version, impactKey: impactKey ?? "" },
        })
      }
      onComplete={onComplete}
    />
  );
}
