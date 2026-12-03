import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { showSetupCard } from "@/features/device-setup/lib/device-setup";
import { useDeviceSetupContext } from "./device-setup-provider";

/**
 * On the workspace home until this device is set up: what is left, and the button that
 * reopens 設定這台裝置 at that step. Dismissing hides it on this device for seven days.
 */
export function DeviceSetupCard({ className }: { className?: string }) {
  const value = useDeviceSetupContext();
  if (!value) return null;
  const { setup, open, firstRun } = value;
  if (firstRun) return null;
  const { ready, memory, pending, context, now } = setup;
  if (!ready || !memory || !context) return null;
  if (!showSetupCard({ memory, pending, inApp: context.inApp !== null, now })) return null;
  const next = pending[0]!;

  return (
    <section
      aria-labelledby="device-setup-card"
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
      <div className="min-w-0 flex-1">
        <h2 id="device-setup-card" className="text-[16px] font-semibold text-pretty">
          完成這台裝置的設定
        </h2>
        <p className="mt-0.5 text-[13.5px] text-primary-foreground/75">剩 {pending.length} 步</p>
      </div>
      <Button
        className="col-span-full row-start-2 mt-3.5 mr-2 h-11 shrink-0 rounded-full bg-marker px-5 font-semibold text-[#191c18] hover:bg-marker/90 sm:mt-0 sm:mr-0 sm:h-10 sm:pointer-coarse:h-11"
        onClick={() => open(next)}
      >
        {next === "install" ? "安裝" : "開啟通知"}
      </Button>
      <button
        type="button"
        aria-label="7 天內不再顯示"
        onClick={() => {
          setup.remember({ cardDismissedAt: Date.now() });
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
