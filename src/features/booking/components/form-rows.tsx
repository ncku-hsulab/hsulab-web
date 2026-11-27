import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { InfoTip } from "./info-tip";

/** iOS-style grouped rows: soft rounded groups, hairlines only between rows inside. */
export function Group({
  title,
  hint,
  footer,
  children,
  className,
}: {
  title?: string;
  /** Shown behind an ⓘ beside the title, not as text under the group. */
  hint?: ReactNode;
  /** Secondary help in small text under the group, outside its surface. */
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("grid gap-1.5", className)}>
      {(title || hint) && (
        <div className="flex min-h-7 items-center gap-0.5 px-1">
          {title && (
            <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              {title}
            </h3>
          )}
          {hint && (
            <InfoTip label={title ? `${title}說明` : "說明"} className={title ? "" : "ml-auto"}>
              {hint}
            </InfoTip>
          )}
        </div>
      )}
      <div className="divide-y divide-border/60 overflow-hidden rounded-2xl bg-muted/45">
        {children}
      </div>
      {footer && (
        <div className="px-3.5 text-[12px] leading-relaxed text-pretty text-muted-foreground">
          {footer}
        </div>
      )}
    </section>
  );
}

export function Row({
  label,
  children,
  htmlFor,
  className,
  info,
}: {
  label: ReactNode;
  children: ReactNode;
  htmlFor?: string;
  className?: string;
  /** This row's explanation, behind an ⓘ beside its label. */
  info?: ReactNode;
}) {
  return (
    <div className={cn("flex min-h-12 items-center gap-3 px-3.5 py-1.5 text-[14px]", className)}>
      <label htmlFor={htmlFor} className="shrink-0 text-foreground">
        {label}
      </label>
      {info && (
        <InfoTip label={typeof label === "string" ? `${label}說明` : "說明"} className="-ml-2">
          {info}
        </InfoTip>
      )}
      <div className="ml-auto flex min-w-0 items-center justify-end gap-2">{children}</div>
    </div>
  );
}

/** A titled part of a settings page: a heading, its current state or summary, then groups. */
export function SettingsBlock({
  title,
  summary,
  summaryOn,
  tour,
  info,
  children,
}: {
  title: string;
  /** Background and caveats, behind an ⓘ beside the title rather than on the page. */
  info?: ReactNode;
  /** One line under the title: the current state (live) or what the part is for. */
  summary?: ReactNode;
  /** The summary reports something switched on (shown in the success colour). */
  summaryOn?: boolean;
  /** A `data-tour` anchor for the guided tour. */
  tour?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section data-tour={tour} aria-labelledby={id} className="grid gap-4">
      <div className="px-1">
        <div className="flex items-center gap-0.5">
          <h2 id={id} className="text-[15px] font-semibold">
            {title}
          </h2>
          {info && (
            <InfoTip label={`${title}說明`} className="-my-1">
              {info}
            </InfoTip>
          )}
        </div>
        {summary !== undefined && (
          <p
            aria-live="polite"
            className={cn(
              "mt-0.5 min-h-5 text-[13px] text-pretty",
              summaryOn ? "text-success" : "text-muted-foreground",
            )}
          >
            {summary}
          </p>
        )}
      </div>
      {children}
    </section>
  );
}

export const inputClass =
  "h-9 min-w-0 rounded-lg bg-background px-2.5 text-[14px] text-foreground ring-1 ring-border/70 outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";

/** A full-width text field inside a group, label as placeholder (as the iPhone does). */
export function FieldRow({
  id,
  label,
  value,
  onChange,
  type = "text",
  maxLength,
  required,
  focusOnOpen,
  inputMode,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  maxLength?: number;
  required?: boolean;
  /** The sheet opens to type here (a new event's title). */
  focusOnOpen?: boolean;
  inputMode?: "url" | "text";
}) {
  return (
    <div className="px-3.5">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={label}
        maxLength={maxLength}
        required={required}
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet opens to type a title
        autoFocus={focusOnOpen}
        inputMode={inputMode}
        className="h-12 w-full bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
      />
    </div>
  );
}
