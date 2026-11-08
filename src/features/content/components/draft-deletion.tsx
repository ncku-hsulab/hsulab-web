import {
  getDraftDeletion,
  changeAdminContent,
} from "@/features/content/server/content-admin.functions";
import { DeletionWizard } from "@/features/workspace/components/deletion-wizard";

export function DraftDeletion({
  kind,
  id,
  disabled,
  onComplete,
}: {
  kind: "blog" | "news" | "page";
  id: string;
  disabled?: boolean;
  onComplete: () => void | Promise<void>;
}) {
  return (
    <DeletionWizard
      disabled={disabled}
      load={() => getDraftDeletion({ data: { kind, id } })}
      execute={(_, version) =>
        changeAdminContent({ data: { action: "delete", kind, id, version } })
      }
      onComplete={onComplete}
    />
  );
}
