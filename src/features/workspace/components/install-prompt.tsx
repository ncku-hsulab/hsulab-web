import { Share, SquarePlus, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  installOffer,
  installPlatform,
  isIosSafari,
  readInstallDismissed,
  writeInstallDismissed,
} from "@/features/workspace/lib/install";

/** Chromium's install event; not in the DOM typings. */
type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const standalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

/**
 * Suggests adding the workspace to the home screen, on phones and tablets only: Chromium's
 * own install sheet when the browser offers one, two short steps on iOS (where push
 * notifications also need the home-screen app). Gone once installed or closed (remembered on
 * this device); it waits while `hidden` (an editor in focus mode, the tour offered or
 * running) or a menu or panel is open.
 */
export function InstallPrompt({ hidden }: { hidden: boolean }) {
  const reduced = useReducedMotion();
  const [platform, setPlatform] = useState<"ios" | "android" | "other">("other");
  const [safari, setSafari] = useState(false);
  const [deferred, setDeferred] = useState<InstallEvent | null>(null);
  const [ready, setReady] = useState(false);
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    if (standalone() || readInstallDismissed(window.localStorage)) return;
    // oxlint-disable-next-line react/set-state-in-effect -- the device is only known after hydration
    setPlatform(installPlatform(navigator.userAgent, navigator.maxTouchPoints));
    setSafari(isIosSafari(navigator.userAgent));
    // Let the page settle first; the suggestion is never the first thing to move.
    const timer = window.setTimeout(() => setReady(true), 1500);
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as InstallEvent);
    };
    const onInstalled = () => setClosed(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const offer = ready
    ? installOffer({ platform, standalone: false, dismissed: closed, canPrompt: deferred !== null })
    : null;

  const dismiss = () => {
    writeInstallDismissed(window.localStorage);
    setClosed(true);
  };
  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    setDeferred(null);
    if (outcome === "accepted") setClosed(true);
  };

  return (
    <AnimatePresence>
      {offer && !hidden && (
        <motion.aside
          aria-labelledby="install-title"
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: 12, transition: { duration: 0.16 } }}
          transition={reduced ? { duration: 0.15 } : { duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
          className={cn(
            "fixed z-40 flex items-start gap-3.5 rounded-3xl bg-card py-4 pr-3 pl-4 shadow-float",
            "inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] sm:right-4 sm:left-auto sm:w-[22rem]",
            // Above a page's floating search capsule or add button instead of covering it.
            "[body:has([data-floating-dock])_&]:bottom-[calc(9rem+env(safe-area-inset-bottom))]",
            "lg:bottom-6 lg:[body:has([data-floating-dock])_&]:bottom-6",
            "[body:has([role=dialog][data-state=open])_&]:hidden [body:has([role=menu][data-state=open])_&]:hidden",
          )}
        >
          <img src="/app/icon-192.png" alt="" className="size-11 shrink-0 rounded-[12px]" />
          <div className="min-w-0 flex-1 pt-0.5">
            <p id="install-title" className="text-[15px] font-semibold break-keep wrap-anywhere">
              把網站管理加到主畫面
            </p>
            {offer === "prompt" ? (
              <>
                <p className="mt-1 text-[13.5px] leading-[1.6] break-keep wrap-anywhere text-muted-foreground">
                  之後從主畫面點一下就能打開。
                </p>
                <Button
                  className="mt-3 h-10 rounded-full px-5 pointer-coarse:h-11"
                  onClick={() => void install()}
                >
                  安裝
                </Button>
              </>
            ) : (
              <>
                <p className="mt-1 text-[13.5px] leading-[1.75] break-keep wrap-anywhere text-muted-foreground">
                  點{safari ? "下方工具列的" : "網址列旁的"}
                  <Share
                    className="mx-0.5 inline size-[15px] -translate-y-px text-foreground"
                    aria-hidden
                  />
                  「分享」，再選
                  <SquarePlus
                    className="mx-0.5 inline size-[15px] -translate-y-px text-foreground"
                    aria-hidden
                  />
                  「加入主畫面」。
                </p>
                <p className="mt-1 text-[12.5px] leading-[1.6] break-keep wrap-anywhere text-muted-foreground">
                  從主畫面打開，才能收到預約通知。
                </p>
              </>
            )}
          </div>
          <button
            type="button"
            aria-label="不用了，不再提示"
            onClick={dismiss}
            className="-mt-1 grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground pointer-coarse:size-10"
          >
            <X className="size-4" aria-hidden />
          </button>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
