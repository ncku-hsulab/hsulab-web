import type { ReactElement } from "react";
import {
  changePublication,
  getPublicationDeletion,
} from "@/features/publications/server/publication-admin.functions";
import { DeletionWizard } from "@/features/workspace/components/deletion-wizard";

export function PublicationDeletion({
  id,
  disabled,
  menu = true,
  trigger,
  label,
  onComplete,
}: {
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
      description="永久刪除這筆成果的中英文內容。成員、其他文章與操作紀錄保留；刪除後無法復原。"
      load={() => getPublicationDeletion({ data: { id } })}
      execute={(_, version, impactKey) =>
        changePublication({ data: { action: "delete", id, version, impactKey: impactKey ?? "" } })
      }
      onComplete={onComplete}
    />
  );
}
