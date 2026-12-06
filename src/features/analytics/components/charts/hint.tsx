import { useState, type ReactElement, type ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ncku-hsulab/ui/tooltip";

/**
 * The black tooltip for a term, a column or a chart mark: on hover and keyboard focus like
 * any tooltip, and on touch a tap toggles it (Radix tooltips ignore touch by default).
 * `children` must be one focusable element (a button, or an SVG mark with tabIndex).
 */
export function Hint({
  content,
  children,
  side = "top",
}: {
  content: ReactNode;
  children: ReactElement;
  side?: "top" | "bottom" | "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger
        asChild
        onPointerDown={(event) => {
          if (event.pointerType === "touch") setOpen((value) => !value);
        }}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side={side} sideOffset={6} className="max-w-64 leading-relaxed">
        {content}
      </TooltipContent>
    </Tooltip>
  );
}

/** A term with a dotted underline that explains itself in a tooltip. */
export function Term({
  label,
  explain,
  className,
}: {
  label: ReactNode;
  explain: ReactNode;
  className?: string;
}) {
  return (
    <Hint content={explain}>
      <button
        type="button"
        className={`cursor-help rounded-sm underline decoration-current/30 decoration-dotted underline-offset-4 focus-visible:outline-none focus-visible:underline focus-visible:decoration-current focus-visible:decoration-solid focus-visible:decoration-2 focus-visible:underline-offset-4 ${className ?? ""}`}
      >
        {label}
      </button>
    </Hint>
  );
}
