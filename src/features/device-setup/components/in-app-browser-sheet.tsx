import { Check, Copy, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  inAppGuide,
  inAppTitle,
  type DeviceContext,
} from "@/features/device-setup/lib/device-setup";
import { GuideSteps } from "./guide-steps";

const closedKey = "hsulab.workspace.in-app-sheet";

/**
 * In LINE, Facebook, Instagram, Messenger or WeChat's built-in browser nothing can be
 * installed and no notification arrives: a sheet says how to open this page in Safari (or
 * Chrome) and copies the link. It does not block the page; closing it lasts for this tab.
 */
export function InAppBrowserSheet({ context }: { context: DeviceContext }) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let closed = false;
    try {
      closed = window.sessionStorage.getItem(closedKey) === "closed";
    } catch {
      // Without storage it simply shows again on the next page load.
    }
    // oxlint-disable-next-line react/set-state-in-effect -- storage is read after hydration
    if (!closed) setOpen(true);
  }, []);

  const close = () => {
    try {
      window.sessionStorage.setItem(closedKey, "closed");
    } catch {
      // Closing still works for this page.
    }
    setOpen(false);
  };

  const copy = async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Older in-app browsers: copy through a selected field.
      const field = document.createElement("textarea");
      field.value = url;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.append(field);
      field.select();
      document.execCommand("copy");
      field.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2400);
  };

  const title = inAppTitle(context);
  return (
    <AnimatePresence>
      {open && (
        <motion.section
          aria-labelledby="in-app-title"
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: 16, transition: { duration: 0.16 } }}
          transition={reduced ? { duration: 0.12 } : { duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-x-0 bottom-0 z-[60] rounded-t-[28px] bg-card px-5 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-float sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-[24rem] sm:rounded-[28px]"
        >
          <div className="flex items-start justify-between gap-3">
            <h2 id="in-app-title" className="pt-1.5 text-[20px] font-semibold tracking-tight">
              {title}
            </h2>
            <button
              type="button"
              aria-label="關閉"
              onClick={close}
              className="-mt-1 -mr-1 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>
          <GuideSteps steps={inAppGuide(context)} className="mt-4" />
          <Button
            variant="secondary"
            className="mt-6 h-12 w-full rounded-full text-[16px] font-semibold"
            onClick={() => void copy()}
          >
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copied ? "已複製" : "複製連結"}
          </Button>
          <p aria-live="polite" className="sr-only">
            {copied ? "已複製連結" : ""}
          </p>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
