import { useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

type Impact = {
  title: string;
  version: number;
  canDelete: boolean;
  counts: Record<string, number>;
};
const labels: Record<string, string> = {
  authorships: "成果作者",
  postAuthorships: "文章作者",
  availabilityRules: "可預約規則",
  availabilityExceptions: "時段例外",
  bookingSettings: "預約設定",
  requestedBookings: "發起預約",
  participations: "受邀預約",
  invitationsSent: "邀請人紀錄",
  events: "行事曆活動",
  notifications: "收件通知",
  notificationPreference: "通知設定",
  pushSubscriptions: "推播訂閱",
  calendarFeed: "行事曆訂閱",
  outboxActor: "通知觸發人",
  auditActor: "稽核操作者",
  accountHistory: "帳號綁定歷史",
  auditHistory: "操作歷史（保留）",
  assetHistory: "照片操作歷史（保留，不阻擋）",
  group: "名錄群組關聯（移除，保留群組）",
  avatar: "頭像資產",
  portrait: "肖像資產",
  centralIdentity: "中央帳號綁定",
  slugHistory: "曾發布網址",
  translations: "其他語言版本（保留）",
  incoming: "正文網址引用（保守比對）",
  navigation: "導覽設定",
  publicationHistory: "發布／下架紀錄",
  publishedTimestamp: "已登記發布時間",
  publishedState: "目前已發布",
  authors: "作者關聯（移除）",
  tags: "標籤關聯（移除）",
  publications: "成果引用關聯（移除，保留成果）",
  referencingPosts: "引用此成果的文章（阻擋刪除）",
};

/** Impact precedes the operator's choice; the server checks it again on execution. */
export function DeletionWizard({
  load,
  execute,
  onComplete,
  member = false,
  disabled = false,
  description,
}: {
  load: () => Promise<{ ok: true; impact: Impact } | { ok: false; error: string }>;
  execute: (action: "hide" | "delete", version: number) => Promise<{ ok: boolean }>;
  onComplete: () => void | Promise<void>;
  member?: boolean;
  disabled?: boolean;
  description?: string;
}) {
  const [open, setOpen] = useState(false);
  const [impact, setImpact] = useState<Impact | null>(null);
  const [choice, setChoice] = useState<"hide" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const previewRequest = useRef(0);
  const cancelButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (choice) cancelButton.current?.focus();
  }, [choice]);
  async function preview() {
    const request = ++previewRequest.current;
    setImpact(null);
    setChoice(null);
    setError("");
    setBusy(true);
    try {
      const result = await load();
      if (request !== previewRequest.current) return;
      if (result.ok) setImpact(result.impact);
      else setError("無法讀取影響，請確認管理權限並重新開啟。");
    } catch {
      if (request === previewRequest.current) setError("無法讀取影響，請稍後重新開啟。");
    } finally {
      if (request === previewRequest.current) setBusy(false);
    }
  }
  async function commit() {
    if (!choice || !impact || busy) return;
    setBusy(true);
    setError("");
    let committed = false;
    try {
      const result = await execute(choice, impact.version);
      if (!result.ok) {
        setChoice(null);
        setImpact(null);
        setError("操作被拒絕或資料已變更，請關閉後重新檢查影響。");
        return;
      }
      committed = true;
      await onComplete();
      setOpen(false);
    } catch {
      setError(
        committed
          ? "操作已完成，但清單更新失敗，請重新整理。"
          : "無法確認操作結果，請重新整理後檢查。",
      );
      setImpact(null);
      setChoice(null);
    } finally {
      setBusy(false);
    }
  }
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (busy && choice) return;
        if (!next) {
          previewRequest.current++;
          setBusy(false);
        }
        setOpen(next);
      }}
    >
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 max-sm:size-11 max-sm:p-0"
          disabled={disabled}
          onClick={() => void preview()}
        >
          <Trash2 aria-hidden />
          <span className="max-sm:sr-only">{member ? "移除成員…" : "刪除草稿…"}</span>
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="max-h-[85dvh] overflow-y-auto motion-reduce:animate-none">
        <AlertDialogHeader>
          <AlertDialogTitle>{choice ? "確認操作" : "先檢查引用與影響"}</AlertDialogTitle>
          <AlertDialogDescription>
            {description ??
              (member
                ? "隱藏保留署名、預約及歷史；永久刪除僅限無中央帳號綁定、無業務關聯且已移除目前照片的成員。群組及照片操作歷史保留，不變更中央帳號。"
                : "只刪除從未發布的所選語言草稿。保留其他語言、成員、成果與稽核；曾發布的內容請使用下架。")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {busy && <output>處理中…</output>}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {impact && (
          <>
            <p className="font-medium">
              {impact.title} · 版本 {impact.version}
            </p>
            {choice ? (
              <p>
                {choice === "hide"
                  ? "將從公開名錄隱藏，保留所有資料。"
                  : "永久刪除草稿／成員資料，無法復原。"}
              </p>
            ) : (
              <>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                  {Object.entries(impact.counts).map(([key, count]) => (
                    <div key={key} className="contents">
                      <dt>{labels[key] ?? key}</dt>
                      <dd>{count}</dd>
                    </div>
                  ))}
                </dl>
                {member && (impact.counts.avatar > 0 || impact.counts.portrait > 0) ? (
                  <p className="text-sm text-muted-foreground">
                    目前仍有頭像或肖像，不能永久刪除。請先取消此視窗，回到這位成員編輯頁的「照片」，使用現有照片編輯器移除目前照片，再重新開啟移除成員並檢查影響。歷史照片操作紀錄會保留，不阻擋刪除。
                  </p>
                ) : (
                  !impact.canDelete && (
                    <p className="text-sm text-muted-foreground">
                      {member
                        ? "仍有帳號綁定或業務關聯，不能永久刪除；可選擇隱藏並保留歷史。"
                        : "有發布紀錄、引用、綁定或資產，不能永久刪除。"}
                    </p>
                  )
                )}
              </>
            )}
          </>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel
            ref={cancelButton}
            className="min-h-11"
            disabled={busy && choice !== null}
          >
            取消
          </AlertDialogCancel>
          {impact &&
            (choice ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={busy}
                  onClick={() => setChoice(null)}
                >
                  返回影響
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  className="min-h-11"
                  disabled={busy}
                  onClick={() => void commit()}
                >
                  {choice === "hide" ? "確認隱藏" : "確認永久刪除"}
                </Button>
              </>
            ) : (
              <>
                {member && (
                  <Button
                    type="button"
                    className="min-h-11"
                    disabled={busy}
                    onClick={() => setChoice("hide")}
                  >
                    隱藏並保留歷史
                  </Button>
                )}
                <Button
                  type="button"
                  variant="destructive"
                  className="min-h-11"
                  disabled={busy || !impact.canDelete}
                  onClick={() => setChoice("delete")}
                >
                  永久刪除
                </Button>
              </>
            ))}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
