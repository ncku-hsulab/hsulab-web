import { X } from "lucide-react";
import { Button } from "@ncku-hsulab/ui/button";
import { cn } from "@/lib/utils";
import { useGettingStarted } from "./getting-started-provider";

/**
 * The workspace home's one card after 稍後: 「完成設定（剩 N 項）」 opens 開始使用; ✕ hides
 * the card on this device for seven days (開始使用 itself does not open by itself again).
 */
export function SetupCard({ className }: { className?: string }) {
  const value = useGettingStarted();
  if (!value?.cardVisible) return null;
  const { setup, open, hideCard } = value;

  return (
    <section
      aria-labelledby="setup-card"
      className={cn(
        "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 bg-primary py-4 pr-2 pl-4 text-primary-foreground max-sm:-mx-4 sm:flex sm:rounded-2xl sm:py-5 sm:pr-3 sm:pl-5",
        className,
      )}
    >
      <img
        src="/app/icon-192.png"
        alt=""
        className="size-12 shrink-0 rounded-[14px] ring-1 ring-primary-foreground/15"
      />
      <h2 id="setup-card" className="min-w-0 flex-1 text-[16px] font-semibold text-pretty">
        完成設定（剩 {setup.progress.left} 項）
      </h2>
      <Button
        className="col-span-full row-start-2 mt-3.5 mr-2 h-11 shrink-0 rounded-full bg-marker px-5 font-semibold text-[#191c18] hover:bg-marker/90 sm:mt-0 sm:mr-0 sm:h-10 sm:pointer-coarse:h-11"
        onClick={open}
      >
        繼續
      </Button>
      <button
        type="button"
        aria-label="7 天內不再顯示"
        title="7 天內不再顯示"
        onClick={() => {
          hideCard();
          // The card leaves; keyboard focus stays on the page instead of the document.
          document.getElementById("main-content")?.focus({ preventScroll: true });
        }}
        className="col-start-3 row-start-1 grid size-10 shrink-0 place-items-center rounded-full text-primary-foreground/70 transition-colors hover:bg-primary-foreground/10 hover:text-primary-foreground pointer-coarse:size-11"
      >
        <X className="size-4.5" aria-hidden />
      </button>
    </section>
  );
}
