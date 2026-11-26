import { motion, useReducedMotion } from "motion/react";
import { useId } from "react";
import { cn } from "@/lib/utils";

/** Single-choice pill filter (iOS-style track, no frame); choices apply immediately. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
  variant = "track",
  tour,
}: {
  value: T;
  /** `tour` is a `data-tour` anchor for the guided tour. */
  options: readonly { value: T; label: string; tour?: string }[];
  onChange: (value: T) => void;
  label: string;
  className?: string;
  /** "plain": no track, for a second row of choices under a tracked one. */
  variant?: "track" | "plain";
  /** A `data-tour` anchor for the whole control. */
  tour?: string;
}) {
  const reduced = useReducedMotion();
  const id = useId();
  return (
    <fieldset
      data-tour={tour}
      className={cn(
        "m-0 inline-flex h-10 min-w-0 w-fit max-w-full items-center overflow-x-auto no-scrollbar overflow-y-hidden rounded-full pointer-coarse:h-11",
        variant === "track" ? "bg-muted/80 p-1" : "gap-0.5 p-0",
        className,
      )}
    >
      <legend className="sr-only">{label}</legend>
      {options.map((option) => {
        const checked = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={checked}
            data-tour={option.tour}
            onClick={() => onChange(option.value)}
            className={cn(
              "relative h-full shrink-0 rounded-full px-3.5 text-[13px] whitespace-nowrap transition-colors",
              checked
                ? "font-medium text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {checked && (
              <motion.span
                layoutId={`segmented-${id}`}
                className={cn(
                  "absolute inset-0 rounded-full",
                  variant === "track" ? "bg-card shadow-soft" : "bg-muted",
                )}
                transition={
                  reduced ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 38 }
                }
              />
            )}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </fieldset>
  );
}
