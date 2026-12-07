import { ArrowRightLeft } from "lucide-react";
import { ActionRow, Section, ValueRow } from "@ncku-hsulab/ui/list";
import { PageState } from "@ncku-hsulab/ui/loading";
import { Notice } from "@ncku-hsulab/ui/page-layout";
import { ListSkeleton } from "@ncku-hsulab/ui/skeleton";
import type { MemberAdmin } from "@/features/members/hooks/use-member-admin";
import {
  useTakeoverPreview,
  type TakeoverPreview,
} from "@/features/members/hooks/use-member-account";

const settingLabels: Record<TakeoverPreview["replaced"][number], string> = {
  bookingSettings: "預約設定",
  notificationPreference: "通知設定",
  calendarFeed: "行事曆訂閱網址",
};

const takeoverSkeleton = <ListSkeleton variant="plain" caption rows={3} />;

/**
 * Shown when the chosen account already belongs to another profile (usually the one
 * created at first login). Explains exactly what moves and what is lost before acting.
 */
export function AccountTakeover({
  admin,
  subject,
  holderId,
  disabled,
}: {
  admin: MemberAdmin;
  subject: string;
  holderId: string;
  disabled: boolean;
}) {
  const { item, account } = admin;
  const takeover = useTakeoverPreview(item?.id ?? "", holderId, item?.version ?? 0);
  if (!item) return null;
  if (holderId === item.id) return <Notice className="mt-4">這個帳號已經綁定在這位成員。</Notice>;
  // The preview's shape while it is read, past 300 ms; the same PageState then fades it in.
  if (takeover.state === "idle" || takeover.state === "loading")
    return <PageState status="loading" skeleton={takeoverSkeleton} label="正在檢查那份檔案" />;
  if (takeover.state === "error")
    return (
      <Notice tone="error" className="mt-4">
        無法讀取那份檔案，請重新搜尋再試。
      </Notice>
    );
  const { preview } = takeover;
  const { holder, moves } = preview;
  const moved = [
    moves.bookings && `${moves.bookings} 筆預約與邀請`,
    moves.events && `${moves.events} 個行事曆項目`,
    moves.bylines && `${moves.bylines} 筆成果與文章署名`,
    moves.availability && "可預約時段",
    moves.notifications && "通知紀錄",
    moves.devices && `${moves.devices} 台通知裝置`,
    moves.calendarFeed && "行事曆訂閱",
  ].filter(Boolean);
  const dropped = [
    preview.discardedProfile.length > 0 && `填寫的${preview.discardedProfile.join("、")}`,
    preview.photos > 0 && "照片",
    holder.isListed && "公開名錄上的位置",
  ].filter(Boolean);
  const points = [
    "帳號改綁到這位成員，對方之後登入就是這份檔案。",
    moved.length > 0 && `${moved.join("、")}會移到這位成員。`,
    preview.shared > 0 && `兩份都在的 ${preview.shared} 筆預約合併成一筆。`,
    preview.replaced.length > 0 &&
      `這位成員已有的${preview.replaced.map((key) => settingLabels[key]).join("、")}會保留，另一份的捨棄。`,
    dropped.length > 0 && `那份的${dropped.join("、")}會一起刪除；這位成員的資料不會被覆寫。`,
    `最後永久刪除「${holder.displayName}」那份${holder.isListed ? "公開" : "不公開"}檔案。`,
  ].filter((point): point is string => Boolean(point));
  return (
    <PageState status="ready" skeleton={takeoverSkeleton}>
      <Section caption={`這個帳號目前綁在「${holder.displayName}」`}>
        {points.map((point) => (
          <ValueRow key={point} label={point} />
        ))}
        <ActionRow
          icon={ArrowRightLeft}
          label="接手帳號並合併"
          destructive
          disabled={disabled}
          onClick={() =>
            void account.bind(subject, {
              holderId: holder.id,
              holderVersion: holder.version,
              holderName: holder.displayName,
            })
          }
        />
      </Section>
    </PageState>
  );
}
