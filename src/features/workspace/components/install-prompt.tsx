import {
  Check,
  Download,
  EllipsisVertical,
  Share,
  Smartphone,
  SquarePlus,
  X,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  installPlatform,
  readInstallDismissed,
  writeInstallDismissed,
} from "@/features/workspace/lib/install";
import { Segmented } from "./segmented";

/** Chromium's install event; not in the DOM typings. */
type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
type Guide = "ios" | "android";

const steps: Record<Guide, { icon: LucideIcon; text: string }[]> = {
  ios: [
    { icon: Share, text: "用 Safari 開啟工作區，點下方工具列的「分享」。" },
    { icon: SquarePlus, text: "往下滑，點「加入主畫面」。" },
    { icon: Check, text: "確認名稱後，點右上角「加入」。" },
    { icon: Smartphone, text: "之後從主畫面的 HsuLab 圖示開啟。" },
  ],
  android: [
    { icon: EllipsisVertical, text: "在 Chrome 點右上角的「⋮」選單。" },
    { icon: Download, text: "點「安裝應用程式」或「加到主畫面」。" },
    { icon: Check, text: "在確認視窗點「安裝」。" },
    { icon: Smartphone, text: "從主畫面或應用程式列表開啟 HsuLab。" },
  ],
};
const notes: Record<Guide, string> = {
  ios: "iPhone 需要 iOS 16.4 以上，並且從主畫面圖示開啟，才能接收通知。Chrome、Edge 也可從分享選單加入主畫面。",
  android: "Samsung 網際網路：點下方「≡」選單 →「新增頁面至」→「主畫面」。",
};

const spring = { type: "spring" as const, stiffness: 420, damping: 36 };

/**
 * Suggests installing the workspace as an app. Phones always get it (with a guide for iOS,
 * which has no install API); desktops only when the browser offers one-click install.
 * Hidden once installed, while an editor is in focus mode, and for good after "略過".
 */
export function InstallPrompt({ hidden }: { hidden: boolean }) {
  const reduced = useReducedMotion();
  const [visible, setVisible] = useState(false);
  const [deferred, setDeferred] = useState<InstallEvent | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guide, setGuide] = useState<Guide>("ios");
  const [platform, setPlatform] = useState<"ios" | "android" | "other">("other");

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone || readInstallDismissed(window.localStorage)) return;
    const detected = installPlatform(navigator.userAgent, navigator.maxTouchPoints);
    // oxlint-disable-next-line react/set-state-in-effect -- the device is only known after hydration
    setPlatform(detected);
    setGuide(detected === "android" ? "android" : "ios");
    // Let the page settle first; the suggestion is never the first thing to move.
    const timer =
      detected === "other" ? undefined : window.setTimeout(() => setVisible(true), 1200);
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as InstallEvent);
      setVisible(true);
    };
    const onInstalled = () => setVisible(false);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const dismiss = () => {
    writeInstallDismissed(window.localStorage);
    setVisible(false);
    setGuideOpen(false);
  };
  const install = async () => {
    if (!deferred) return setGuideOpen(true);
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    setDeferred(null);
    if (outcome === "accepted") setVisible(false);
  };

  return (
    <>
      <AnimatePresence>
        {visible && !hidden && (
          <motion.aside
            aria-label="安裝工作區"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 16, transition: { duration: 0.16 } }}
            transition={reduced ? { duration: 0.15 } : spring}
            className={cn(
              "fixed z-40 flex items-start gap-3 rounded-2xl bg-card p-4 shadow-[0_18px_50px_-12px_rgb(16_26_16/0.28)]",
              "inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] lg:inset-x-auto",
              // Sit above a page's floating search capsule or add button instead of covering it.
              "[body:has([data-floating-dock])_&]:bottom-[calc(9rem+env(safe-area-inset-bottom))] lg:[body:has([data-floating-dock])_&]:bottom-6",
              "lg:right-6 lg:bottom-6 lg:w-[22rem]",
            )}
          >
            <img src="/app/icon-192.png" alt="" className="size-11 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold">安裝 HsuLab 網站管理</p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">
                從主畫面直接開啟，之後也能接收預約通知。
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => void install()}>
                  {deferred ? "安裝" : "怎麼安裝"}
                </Button>
                {deferred && platform !== "other" && (
                  <Button size="sm" variant="ghost" onClick={() => setGuideOpen(true)}>
                    安裝說明
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={dismiss}>
                  略過
                </Button>
              </div>
            </div>
            <button
              type="button"
              aria-label="稍後再說"
              onClick={() => setVisible(false)}
              className="-m-1 grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-4" aria-hidden />
            </button>
          </motion.aside>
        )}
      </AnimatePresence>

      <Dialog open={guideOpen} onOpenChange={setGuideOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>安裝到主畫面</DialogTitle>
            <DialogDescription>安裝後像 App 一樣全螢幕開啟，並可開啟預約通知。</DialogDescription>
          </DialogHeader>
          <Segmented
            label="裝置"
            value={guide}
            onChange={setGuide}
            options={[
              { value: "ios", label: "iPhone／iPad" },
              { value: "android", label: "Android" },
            ]}
          />
          <div className="relative overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={guide}
                initial={reduced ? { opacity: 0 } : { opacity: 0, x: guide === "ios" ? -24 : 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, x: guide === "ios" ? 24 : -24 }}
                transition={reduced ? { duration: 0.12 } : spring}
              >
                <ol className="grid gap-2">
                  {steps[guide].map((step, index) => (
                    <motion.li
                      key={step.text}
                      initial={reduced ? false : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ ...spring, delay: reduced ? 0 : 0.05 + index * 0.05 }}
                      className="flex items-center gap-3 rounded-xl bg-muted/60 px-3 py-2.5"
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-background text-foreground">
                        <step.icon className="size-4" aria-hidden />
                      </span>
                      <span className="text-[14px] leading-snug">
                        <span className="sr-only">第 {index + 1} 步：</span>
                        {step.text}
                      </span>
                    </motion.li>
                  ))}
                </ol>
                <p className="mt-3 text-[12.5px] leading-relaxed text-muted-foreground">
                  {notes[guide]}
                </p>
              </motion.div>
            </AnimatePresence>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            {deferred && guide === "android" && (
              <Button onClick={() => void install()}>直接安裝</Button>
            )}
            <Button variant="ghost" onClick={dismiss}>
              不再顯示
            </Button>
            <Button variant="secondary" onClick={() => setGuideOpen(false)}>
              知道了
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
