import type { ReactElement } from "react";
import {
  changePublication,
  getPublicationDeletion,
} from "@/features/publications/server/publication-admin.functions";
import { DeletionWizard, type DeletionPlan } from "@/features/workspace/components/deletion-wizard";

type Impact = Extract<Awaited<ReturnType<typeof getPublicationDeletion>>, { ok: true }>["impact"];

function plan(impact: Impact): DeletionPlan {
  const c = impact.counts;
  return {
    title: impact.title,
    version: impact.version,
    impactKey: impact.impactKey,
    removed: [
      "這筆成果的中英文內容",
      ...(c.authors > 0 ? [`${c.authors} 筆作者署名`] : []),
      ...(c.images > 0 ? [`${c.images} 張只用在這裡的圖片（24 小時後從儲存空間清除）`] : []),
    ],
    changed: [
      ...(c.publishedState > 0 ? ["目前已公開，會從成果列表消失"] : []),
      ...(c.referencingPosts > 0 ? [`${c.referencingPosts} 篇文章不再連到這筆成果`] : []),
      ...(c.incoming > 0 ? [`${c.incoming} 份內容裡連到這筆成果的連結會失效`] : []),
    ],
    kept: [
      ...(c.sharedImages > 0 ? [`${c.sharedImages} 張其他內容也在用的圖片`] : []),
      "成員檔案、文章本文與操作紀錄",
    ],
  };
}

export function PublicationDeletion({
  id,
  menu = true,
  trigger,
  label,
  onComplete,
}: {
  id: string;
  menu?: boolean;
  trigger?: ReactElement;
  label?: string;
  onComplete: () => void | Promise<void>;
}) {
  return (
    <DeletionWizard
      menu={menu}
      trigger={trigger}
      label={label}
      load={async () => {
        const result = await getPublicationDeletion({ data: { id } });
        return result.ok ? { ok: true, plan: plan(result.impact) } : { ok: false };
      }}
      execute={(_, { version, impactKey }) =>
        changePublication({ data: { action: "delete", id, version, impactKey: impactKey ?? "" } })
      }
      onComplete={onComplete}
    />
  );
}
