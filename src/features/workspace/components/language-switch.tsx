import { m, useReducedMotion } from "motion/react";
import { useId } from "react";
import { cn } from "@/lib/utils";

export type EditLanguage = "zh" | "en";

const options: { value: EditLanguage; label: string; short: string }[] = [
  { value: "zh", label: "中文", short: "中" },
  { value: "en", label: "English", short: "EN" },
];

/**
 * Which language the editor shows. Both languages belong to the same item; switching only
 * changes the fields on screen. `status` adds a short note under each language (e.g. 已發布).
 */
export function LanguageSwitch({
  value,
  onChange,
  status,
  disabled,
  className,
}: {
  value: EditLanguage;
  onChange: (value: EditLanguage) => void;
  status?: Partial<Record<EditLanguage, string>>;
  disabled?: boolean;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const id = useId();
  return (
    <fieldset
      disabled={disabled}
      className={cn("m-0 flex shrink-0 gap-0.5 rounded-full border-0 bg-muted p-0.5", className)}
    >
      <legend className="sr-only">編輯語言</legend>
      {options.map((option) => {
        const active = option.value === value;
        const note = status?.[option.value];
        return (
          <label
            key={option.value}
            title={note ? `${option.label} · ${note}` : option.label}
            className={cn(
              "relative flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-ring has-disabled:cursor-not-allowed has-disabled:opacity-60",
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <input
              type="radio"
              name={id}
              value={option.value}
              checked={active}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {active && (
              <m.span
                layoutId={`language-${id}`}
                transition={
                  reduced ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 40 }
                }
                className="absolute inset-0 rounded-full bg-card shadow-soft"
                aria-hidden
              />
            )}
            <span className="relative sm:hidden">{option.short}</span>
            <span className="relative max-sm:hidden">{option.label}</span>
            {note && (
              <span className="relative text-[11px] font-normal text-muted-foreground max-sm:hidden">
                {note}
              </span>
            )}
          </label>
        );
      })}
    </fieldset>
  );
}
