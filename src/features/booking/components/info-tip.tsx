import { Info } from "lucide-react";
import { useSyncExternalStore, type ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const narrowQuery = "(max-width: 639px)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(narrowQuery);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/** Phones get a bottom sheet: a floating card has no room to stay on screen there. */
function useNarrow() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(narrowQuery).matches,
    () => false,
  );
}

/** Explanations stay one tap away instead of crowding the page. */
export function InfoTip({
  label = "說明",
  children,
  className,
}: {
  label?: string;
  children: ReactNode;
  className?: string;
}) {
  const narrow = useNarrow();
  const trigger = (
    <button
      type="button"
      aria-label={label}
      onPointerDown={(event) => event.stopPropagation()}
      className={cn(
        "grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        className,
      )}
    >
      <Info className="size-4" aria-hidden />
    </button>
  );

  if (narrow)
    return (
      <Sheet>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent
          side="bottom"
          className="max-h-[85dvh] gap-0 rounded-t-3xl border-0 px-5 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        >
          <SheetTitle className="pr-8 text-[15px]">{label}</SheetTitle>
          <div className="mt-3 overflow-y-auto overscroll-contain text-[14px] leading-relaxed">
            {children}
          </div>
        </SheetContent>
      </Sheet>
    );

  return (
    <Popover>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      {/* Bounded by the room Radix measured on the chosen side, so it never leaves the window. */}
      <PopoverContent
        align="start"
        collisionPadding={12}
        className="max-h-[min(var(--radix-popover-content-available-height),26rem)] w-80 max-w-[calc(100vw-24px)] overflow-y-auto overscroll-contain surface-inverse rounded-xl shadow-[0_10px_30px_-10px_rgb(25_28_24/0.45)] bg-[#1f231e] px-3.5 py-3 text-[13px] leading-relaxed ring-0"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
