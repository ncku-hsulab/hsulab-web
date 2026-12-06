import { ArrowRightLeft, Loader2 } from "lucide-react";
import type { MemberAdmin } from "@/features/members/hooks/use-member-admin";
import {
  useTakeoverPreview,
  type TakeoverPreview,
} from "@/features/members/hooks/use-member-account";
import { Button } from "@ncku-hsulab/ui/button";

const settingLabels: Record<TakeoverPreview["replaced"][number], string> = {
  bookingSettings: "預約設定",
  notificationPreference: "通知設定",
  calendarFeed: "行事曆訂閱網址",
};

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
  if (holderId === item.id)
    return <p className="text-sm text-muted-foreground">這個帳號已經綁定在這位成員。</p>;
  if (takeover.state === "idle" || takeover.state === "loading")
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        檢查那份檔案的資料…
      </p>
    );
  if (takeover.state === "error")
    return (
      <p role="alert" className="text-sm text-destructive">
        無法讀取那份檔案，請重新搜尋再試。
      </p>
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
  return (
    <section
      aria-labelledby="takeover-title"
      className="grid gap-3 rounded-2xl bg-warning-soft/70 p-4 text-sm"
    >
      <h3 id="takeover-title" className="font-medium">
        這個帳號目前綁在「{holder.displayName}」
      </h3>
      <ul className="grid list-disc gap-1 pl-5 text-foreground/80">
        <li>帳號改綁到這位成員，對方之後登入就是這份檔案。</li>
        {moved.length > 0 && <li>{moved.join("、")}會移到這位成員。</li>}
        {preview.shared > 0 && <li>兩份都在的 {preview.shared} 筆預約合併成一筆。</li>}
        {preview.replaced.length > 0 && (
          <li>
            這位成員已有的
            {preview.replaced.map((key) => settingLabels[key]).join("、")}
            會保留，另一份的捨棄。
          </li>
        )}
        {dropped.length > 0 && (
          <li>那份的{dropped.join("、")}會一起刪除；這位成員的資料不會被覆寫。</li>
        )}
        <li>
          最後永久刪除「{holder.displayName}」那份{holder.isListed ? "公開" : "不公開"}檔案。
        </li>
      </ul>
      <Button
        type="button"
        disabled={disabled}
        onClick={() =>
          void account.bind(subject, {
            holderId: holder.id,
            holderVersion: holder.version,
            holderName: holder.displayName,
          })
        }
      >
        <ArrowRightLeft />
        接手帳號並合併
      </Button>
    </section>
  );
}
