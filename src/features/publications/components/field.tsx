import { type ReactNode } from "react";
import { Label } from "@/components/ui/label";

/**
 * The settings panel's frameless field: a soft filled box like the editor canvas and the
 * address field. Locked (published) values stay readable instead of fading to grey.
 */
export const softInput =
  "h-11 rounded-xl border-0 bg-muted/45 px-3.5 shadow-none placeholder:text-muted-foreground/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/40 disabled:bg-muted/30 disabled:text-foreground/75 disabled:opacity-100";

export function Field({
  label,
  htmlFor,
  hint,
  className,
  children,
}: {
  label: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className ? `grid min-w-0 gap-1.5 ${className}` : "grid min-w-0 gap-1.5"}>
      <Label htmlFor={htmlFor} className="px-1 text-[13px] font-medium text-muted-foreground">
        {label}
      </Label>
      {children}
      {hint && (
        <p className="px-1 text-[12.5px] leading-relaxed text-pretty text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}
