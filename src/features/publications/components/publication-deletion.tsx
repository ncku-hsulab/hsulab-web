import {
  changePublication,
  getPublicationDeletion,
} from "@/features/publications/server/publication-admin.functions";
import { DeletionWizard } from "@/features/workspace/components/deletion-wizard";

export function PublicationDeletion({
  id,
  disabled,
  onComplete,
}: {
  id: string;
  disabled?: boolean;
  onComplete: () => void | Promise<void>;
}) {
  return (
    <DeletionWizard
      disabled={disabled}
      description="只刪除從未發布且沒有被引用的成果草稿，包含同筆資料的中英文欄位。作者關聯會移除，成員、文章、其他成果與稽核保留；曾發布的成果請使用下架。"
      load={() => getPublicationDeletion({ data: { id } })}
      execute={(_, version) => changePublication({ data: { action: "delete", id, version } })}
      onComplete={onComplete}
    />
  );
}
