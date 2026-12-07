import { LogIn } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@ncku-hsulab/ui/button";
import { DelayedSpinner } from "@ncku-hsulab/ui/loading";
import type { SignInAgain } from "@/features/auth/hooks/use-sign-in-again";

/**
 * Shown in an editor when its session ended: the edits stay on the page, one button signs in
 * again in a separate window, and `then` says what continues by itself afterwards.
 */
export function SignInAgainNotice({
  signIn,
  then,
  className,
}: {
  signIn: SignInAgain;
  /** What happens after signing in, e.g. 「會自動儲存」. */
  then: string;
  className?: string;
}) {
  if (!signIn.needed) return null;
  const waiting = signIn.state === "waiting";
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg bg-warning-soft px-3.5 py-3 text-sm text-foreground",
        className,
      )}
    >
      <p className="min-w-0 flex-1 basis-60 text-pretty">
        <span className="font-medium">登入已逾時。</span>
        {signIn.state === "blocked"
          ? "瀏覽器擋下了登入視窗；請允許這個網站開啟彈出式視窗，再按一次。"
          : waiting
            ? `請在新視窗完成登入，完成後${then}。`
            : `你的編輯都還在這頁；重新登入後${then}。`}
      </p>
      <Button type="button" size="sm" className="rounded-full" onClick={signIn.signIn}>
        {/* Waiting on the sign-in window: a spinner only once it lasts past 300 ms. */}
        <DelayedSpinner pending={waiting} fallback={<LogIn />} label="等待登入" />
        {waiting ? "重新開啟登入視窗" : "重新登入"}
      </Button>
    </div>
  );
}
