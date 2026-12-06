import {
  changeMemberDeletion,
  getMemberDeletion,
} from "@/features/members/server/member-deletion.functions";
import { useDeletion, type DeletionPlan } from "@/features/workspace/components/deletion-wizard";

type Impact = Extract<Awaited<ReturnType<typeof getMemberDeletion>>, { ok: true }>["impact"];

function plan(impact: Impact): DeletionPlan {
  const { member, bylines, bookings } = impact;
  const byline = [
    bylines.publications > 0 && `${bylines.publications} 筆成果`,
    bylines.posts > 0 && `${bylines.posts} 篇文章`,
  ].filter(Boolean);
  return {
    title: member.displayName,
    version: member.version,
    removed: [
      "成員檔案與個人頁",
      ...(member.isListed ? ["公開名錄上的位置"] : []),
      ...(impact.photos.length ? ["頭像與肖像照片"] : []),
      ...(member.linked ? ["單一入口帳號的綁定"] : []),
      ...(bookings.requested > 0
        ? [
            `${bookings.requested} 筆他發起的預約` +
              (bookings.others > 0 ? `（${bookings.others} 位參與者的行事曆也會移除）` : ""),
          ]
        : []),
      ...(impact.participations > 0 ? [`${impact.participations} 筆受邀的預約`] : []),
      ...(impact.events > 0 ? [`${impact.events} 個個人行事曆項目`] : []),
      ...(impact.availability > 0 ? ["可預約時段與預約設定"] : []),
      ...(impact.notifications > 0 ? [`${impact.notifications} 則通知`] : []),
      ...(impact.devices > 0 ? [`${impact.devices} 台通知裝置`] : []),
      ...(impact.calendarFeed ? ["行事曆訂閱網址"] : []),
    ],
    changed: [
      ...(byline.length
        ? [`${byline.join("、")}的作者改為純文字「${member.displayName}」，不再連到個人頁`]
        : []),
      ...(member.grouped ? ["從所屬群組移除"] : []),
    ],
    kept: [...(member.linked ? ["單一入口帳號本身"] : []), "操作紀錄"],
    note: impact.self
      ? "這是你自己的檔案。刪除後你下次登入時，會建立一份新的不公開檔案。"
      : member.linked
        ? "對方下次登入時，會建立一份新的不公開檔案。"
        : undefined,
    alternative: member.isListed
      ? { label: "改為不公開", summary: "只從公開名錄隱藏，所有資料保留，之後可以再公開。" }
      : undefined,
  };
}

/**
 * Deleting a member (or hiding them instead): `start()` from the editor's ⋯, and the `dialogs`
 * to render beside it.
 */
export function useMemberDeletion(id: string, onComplete: () => void | Promise<void>) {
  return useDeletion({
    load: async () => {
      const result = await getMemberDeletion({ data: { id } });
      return result.ok ? { ok: true, plan: plan(result.impact) } : { ok: false };
    },
    execute: (action, { version }) => changeMemberDeletion({ data: { id, action, version } }),
    onComplete,
  });
}
