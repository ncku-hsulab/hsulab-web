import { useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { MoreHorizontal, Trash2 } from "lucide-react";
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

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type Impact = {
  title: string;
  version: number;
  impactKey?: string;
  canDelete: boolean;
  counts: Record<string, number>;
};
const memberImpacts: Record<string, string> = {
  authorships: "筆成果署名",
  postAuthorships: "篇文章署名",
  availabilityRules: "項可預約時段",
  availabilityExceptions: "項時段例外",
  bookingSettings: "項預約設定",
  requestedBookings: "筆發起的預約",
  participations: "筆受邀預約",
  invitationsSent: "筆發出的邀請",
  events: "項行事曆活動",
  notifications: "則通知",
  notificationPreference: "項通知設定",
  pushSubscriptions: "項推播訂閱",
  calendarFeed: "項行事曆訂閱",
  outboxActor: "筆通知發送紀錄",
  auditActor: "筆操作紀錄",
  accountHistory: "筆帳號綁定紀錄",
  centralIdentity: "個綁定帳號",
};
function impactLines(impact: Impact, member: boolean) {
  const counts = impact.counts;
  if (member)
    return [
      ...Object.entries(memberImpacts)
        .filter(([key]) => counts[key] > 0)
        .map(([key, label]) => `保留 ${counts[key]} ${label}。`),
      ...(counts.group > 0 ? ["移除群組關聯，群組本身保留。"] : []),
      ...(counts.auditHistory > 0 || counts.assetHistory > 0 ? ["操作與照片歷史紀錄保留。"] : []),
    ];
  return [
    ...(counts.publishedState > 0 ? ["此內容目前已公開，刪除後將無法瀏覽。"] : []),
    ...(counts.navigation > 0 ? [`移除 ${counts.navigation} 處指向此內容的網站導覽。`] : []),
    ...(counts.incoming > 0 ? [`保留 ${counts.incoming} 筆引用內容，其中的連結可能失效。`] : []),
    ...(counts.referencingPosts > 0
      ? [`保留 ${counts.referencingPosts} 篇相關文章，移除與此成果的關聯。`]
      : []),
    ...(counts.translations > 0 ? [`保留 ${counts.translations} 個其他語言版本。`] : []),
  ];
}

export function DeletionActions({
  children,
  disabled,
  label = "更多選項",
}: {
  children: ReactNode;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 rounded-full text-muted-foreground"
          aria-label={label}
          disabled={disabled}
        >
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="motion-reduce:animate-none">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Impact precedes the operator's choice; the server checks it again on execution. */
export function DeletionWizard({
  load,
  execute,
  onComplete,
  member = false,
  disabled = false,
  description,
  menu = false,
  trigger,
  label,
}: {
  load: () => Promise<{ ok: true; impact: Impact } | { ok: false; error: string }>;
  execute: (
    action: "hide" | "delete",
    version: number,
    impactKey?: string,
  ) => Promise<{ ok: boolean }>;
  onComplete: () => void | Promise<void>;
  member?: boolean;
  disabled?: boolean;
  description?: string;
  menu?: boolean;
  trigger?: ReactElement;
  label?: string;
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
  function choose(action: "hide" | "delete") {
    if (!impact || busy || (action === "delete" && !impact.canDelete)) return;
    setChoice(action);
  }
  async function commit() {
    if (!choice || !impact || busy) return;
    setBusy(true);
    setError("");
    let committed = false;
    try {
      const result = await execute(choice, impact.version, impact.impactKey);
      if (!result.ok) {
        setChoice(null);
        setImpact(null);
        setError("資料或引用已變更，或目前無法操作，請重新檢查影響。");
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
      {menu ? (
        <DeletionActions disabled={disabled} label={label ? `${label}的選項` : "更多選項"}>
          <AlertDialogTrigger asChild>
            <DropdownMenuItem
              variant="destructive"
              className="min-h-11"
              onSelect={(event) => event.preventDefault()}
              onClick={() => void preview()}
            >
              <Trash2 aria-hidden />
              刪除…
            </DropdownMenuItem>
          </AlertDialogTrigger>
        </DeletionActions>
      ) : (
        <AlertDialogTrigger asChild onClick={() => void preview()}>
          {trigger ?? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="rounded-full max-sm:size-11 max-sm:p-0"
              disabled={disabled}
            >
              <Trash2 aria-hidden />
              <span className="max-sm:sr-only">{member ? "移除成員…" : "刪除…"}</span>
            </Button>
          )}
        </AlertDialogTrigger>
      )}
      <AlertDialogContent className="max-h-[85dvh] overflow-y-auto motion-reduce:animate-none">
        <AlertDialogHeader>
          <AlertDialogTitle className="break-words">
            {impact
              ? `${choice === "hide" ? "隱藏" : "刪除"}「${impact.title}」${choice ? "？" : ""}`
              : "刪除內容"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {description ??
              (member
                ? "可隱藏成員並保留資料。仍有帳號綁定、相關紀錄或目前照片時，無法永久刪除。"
                : "永久刪除後無法復原，操作紀錄保留。")}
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
            {choice ? (
              <p className="text-sm">
                {choice === "hide"
                  ? "從公開名錄隱藏，所有資料保留。"
                  : "確定永久刪除此內容？這項操作無法復原。"}
              </p>
            ) : (
              <>
                {impactLines(impact, member).length > 0 && (
                  <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
                    {impactLines(impact, member).map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                )}
                {member && (impact.counts.avatar > 0 || impact.counts.portrait > 0) && (
                  <p className="text-sm text-muted-foreground">
                    請先取消此視窗，回到成員編輯頁的「照片」移除目前頭像與肖像，再重新檢查。照片歷史紀錄會保留。
                  </p>
                )}
                {!impact.canDelete && (
                  <p className="text-sm text-muted-foreground">
                    {member
                      ? "仍有帳號綁定、相關紀錄或照片，暫時無法永久刪除；可先隱藏並保留資料。"
                      : "目前無法刪除，請重新檢查影響。"}
                  </p>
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
          {!impact && !busy && error && (
            <Button type="button" className="min-h-11" onClick={() => void preview()}>
              重新檢查影響
            </Button>
          )}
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
                    onClick={() => choose("hide")}
                  >
                    隱藏並保留歷史
                  </Button>
                )}
                <Button
                  type="button"
                  variant="destructive"
                  className="min-h-11"
                  disabled={busy || !impact.canDelete}
                  onClick={() => choose("delete")}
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
