import type { ReactElement } from "react";
import {
  getDraftDeletion,
  changeAdminContent,
} from "@/features/content/server/content-admin.functions";
import { notifyWorkspaceBadgesChanged } from "@/features/workspace/lib/badge-events";
import {
  DeletionWizard,
  useDeletion,
  type DeletionPlan,
} from "@/features/workspace/components/deletion-wizard";

type Impact = Extract<Awaited<ReturnType<typeof getDraftDeletion>>, { ok: true }>["impact"];

const kinds = { blog: "文章", news: "消息", page: "頁面" } as const;

function plan(kind: keyof typeof kinds, impact: Impact): DeletionPlan {
  const c = { authors: 0, tags: 0, publications: 0, ...impact.counts };
  const noun = kinds[kind];
  return {
    title: impact.title,
    version: impact.version,
    impactKey: impact.impactKey,
    removed: [
      `這篇${noun}的內容與草稿`,
      ...(c.revision > 0 ? ["還沒發布的變更"] : []),
      ...(c.slugHistory > 0 ? [`${c.slugHistory} 個舊網址的轉址`] : []),
      ...(c.images > 0 ? [`${c.images} 張只用在這裡的圖片（24 小時後從儲存空間清除）`] : []),
    ],
    changed: [
      ...(c.publishedState > 0 ? [`目前已公開，訪客之後會看到「找不到頁面」`] : []),
      ...(c.navigation > 0 ? ["從網站導覽移除"] : []),
      ...(c.incoming > 0 ? [`${c.incoming} 份內容裡連到這篇的連結會失效`] : []),
      ...(c.publications > 0 ? [`與 ${c.publications} 筆成果的關聯解除`] : []),
      ...(c.authors + c.tags > 0 ? ["作者與標籤的關聯解除"] : []),
    ],
    kept: [
      ...(c.translations > 0 ? [`${c.translations} 個其他語言版本`] : []),
      ...(c.sharedImages > 0 ? [`${c.sharedImages} 張其他內容也在用的圖片`] : []),
      "成員、成果與操作紀錄",
    ],
  };
}

/** Reads and deletes one article, news item or page (the review decides how much friction). */
const draftFlow = (
  kind: keyof typeof kinds,
  id: string,
  onComplete: () => void | Promise<void>,
) => ({
  load: async () => {
    const result = await getDraftDeletion({ data: { kind, id } });
    return result.ok
      ? { ok: true as const, plan: plan(kind, result.impact) }
      : { ok: false as const };
  },
  execute: async (_: unknown, { version, impactKey }: DeletionPlan) => {
    const result = await changeAdminContent({
      data: { action: "delete", kind, id, version, impactKey: impactKey ?? "" },
    });
    if (result.ok) notifyWorkspaceBadgesChanged();
    return result;
  },
  onComplete,
});

/** For a control that starts it itself (a row's swipe): `start()` and the `dialogs` to render. */
export const useDraftDeletion = (
  kind: keyof typeof kinds,
  id: string,
  onComplete: () => void | Promise<void>,
) => useDeletion(draftFlow(kind, id, onComplete));

export function DraftDeletion({
  kind,
  id,
  menu = true,
  trigger,
  label,
  onComplete,
}: {
  kind: keyof typeof kinds;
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
      {...draftFlow(kind, id, onComplete)}
    />
  );
}
