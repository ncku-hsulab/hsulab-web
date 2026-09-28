import { motion, useReducedMotion } from "motion/react";
import { useId } from "react";
import { cn } from "@/shared/lib/utils";

/** Single-choice pill filter; choices apply immediately. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const id = useId();
  return (
    <fieldset
      className={cn(
        "m-0 inline-flex h-10 min-w-0 w-fit max-w-full items-center overflow-x-auto no-scrollbar overflow-y-hidden rounded-lg border border-border bg-card p-1 pointer-coarse:h-11",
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
            onClick={() => onChange(option.value)}
            className={cn(
              "relative h-full shrink-0 rounded-md px-3.5 text-[13px] whitespace-nowrap transition-colors",
              checked
                ? "font-medium text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {checked && (
              <motion.span
                layoutId={`segmented-${id}`}
                className="absolute inset-0 rounded-md bg-muted"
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
