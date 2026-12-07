import { useEffect, useRef, useState, type MouseEvent } from "react";
import { currentAuthWindowMode, isStandalone } from "@/lib/display-mode";
import {
  newAuthAttempt,
  openAuthWindow,
  reportAuthPopup,
  watchAuthPopup,
} from "@/features/auth/lib/auth-popup";
import { LoginPage } from "./login-page";

type State = "idle" | "waiting" | "blocked" | "done";

/**
 * /workspace/sign-in: the workspace's own sign-in page, inside the installed app's scope.
 *
 * - In a browser tab (and Apple's web apps) it continues to Portal in this window at once;
 *   the link is the fallback without JavaScript. After 登出 it waits for a click instead.
 * - In an installed Chromium app, Portal opens in a separate browser window on click, and the
 *   app window stays here until that window reports back (`?done=<nonce>`), then goes on.
 */
export function WorkspaceSignInPage({
  returnTo,
  signedOut,
  done,
}: {
  returnTo: string;
  signedOut: boolean;
  /** Set on the popup's last page: report to the workspace window and close. */
  done: string | null;
}) {
  const loginHref = `/auth/login?returnTo=${encodeURIComponent(returnTo)}`;
  const [state, setState] = useState<State>(done ? "done" : "idle");
  const [installed, setInstalled] = useState(false);
  const stop = useRef<(() => void) | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react/set-state-in-effect -- display mode is known only in the browser
    setInstalled(isStandalone());
    if (done) {
      reportAuthPopup(done, "signed_in=1");
      return;
    }
    if (!signedOut && currentAuthWindowMode() === "window") window.location.replace(loginHref);
    return () => stop.current?.();
  }, [done, signedOut, loginHref]);

  function signIn(event: MouseEvent<HTMLAnchorElement>) {
    if (currentAuthWindowMode() === "window") return;
    // Opened inside the click, so the browser lets the window through.
    event.preventDefault();
    stop.current?.();
    const nonce = newAuthAttempt(window.sessionStorage);
    const popup = openAuthWindow(`${loginHref}&popup=${nonce}`);
    if (!popup) {
      setState("blocked");
      return;
    }
    setState("waiting");
    stop.current = watchAuthPopup({
      nonce,
      popup,
      onResult: () => window.location.replace(returnTo),
      onClosed: () => setState("idle"),
    });
  }

  if (state === "done")
    return (
      <LoginPage
        title="已登入"
        note="可以回到網站管理了。"
        action={{ label: "回到網站管理", href: returnTo }}
        backExternal={installed}
      />
    );
  return (
    <LoginPage
      title={signedOut ? "已登出" : "登入網站管理"}
      note={signedOut ? "要繼續使用，請重新登入。" : "使用 HsuLab 單一入口帳號登入。"}
      action={{ label: "以 HsuLab 帳號登入", href: loginHref, onClick: signIn }}
      status={
        state === "waiting"
          ? "請在新開的視窗完成登入。"
          : state === "blocked"
            ? "瀏覽器擋下了登入視窗。請允許這個網站開啟彈出式視窗，再試一次。"
            : null
      }
      backExternal={installed}
    />
  );
}
