import { Info } from "lucide-react";
import type { ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/** Explanations stay one tap away instead of crowding the sheet. */
export function InfoTip({
  label = "說明",
  children,
  className,
}: {
  label?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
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
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={12}
        className="max-h-[min(70dvh,32rem)] w-80 max-w-[calc(100vw-24px)] overflow-y-auto overscroll-contain text-[13px] leading-relaxed"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
