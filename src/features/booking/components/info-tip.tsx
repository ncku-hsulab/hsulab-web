import { Info, X } from "lucide-react";
import { useSyncExternalStore, type ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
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
        {/* The same dark explanation surface as the desktop popover, as a soft bottom sheet. */}
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="surface-inverse gap-0 [--sheet-max:85dvh] rounded-t-[28px] border-0 px-5 pt-2.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_-12px_40px_-16px_rgb(25_28_24/0.45)]"
        >
          <span
            aria-hidden
            className="mx-auto mb-3 h-1 w-9 shrink-0 rounded-full bg-foreground/25"
          />
          <div className="flex items-start gap-3">
            <SheetTitle className="min-w-0 flex-1 pt-1 text-[15px] text-foreground">
              {label}
            </SheetTitle>
            <SheetClose
              aria-label="關閉"
              className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-foreground/40"
            >
              <X className="size-4" aria-hidden />
            </SheetClose>
          </div>
          <div className="mt-3 min-w-0 overflow-x-hidden overflow-y-auto overscroll-contain text-[14px] leading-relaxed">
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
        className="max-h-[min(var(--radix-popover-content-available-height),34rem)] w-80 max-w-[calc(100vw-24px)] overflow-x-hidden overflow-y-auto overscroll-contain surface-inverse rounded-xl shadow-[0_12px_32px_-12px_rgb(25_28_24/0.4)] bg-[#1f231e] px-3.5 py-3 text-[13px] leading-relaxed ring-0"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
