import type { ReactNode } from "react";
import { FieldRow as PackageFieldRow, Section } from "@ncku-hsulab/ui/list";
import { cn } from "@/lib/utils";

/**
 * The calendar's and the settings' grouped rows, drawn with the package's `Section` and rows
 * (UI-PATTERNS §3). Children are rows (`li`): `Row`, `FieldRow`, `ItemRow` or the package's.
 */
export function Group({
  title,
  hint,
  footer,
  label,
  children,
  className,
  tour,
}: {
  title?: string;
  /** Behind the ⓘ after the title (only with a title). */
  hint?: ReactNode;
  /** One line under the group. */
  footer?: ReactNode;
  /** The accessible name without a title. */
  label?: string;
  children: ReactNode;
  className?: string;
  tour?: string;
}) {
  if (title)
    return (
      <Section caption={title} info={hint} footer={footer} className={className} tour={tour}>
        {children}
      </Section>
    );
  return (
    <Section label={label} footer={footer} className={className} tour={tour}>
      {children}
    </Section>
  );
}

/** A label on the left and its control(s) at the row's end (a switch, a time, a picker). */
export function Row({
  label,
  children,
  htmlFor,
  info,
}: {
  label: ReactNode;
  children: ReactNode;
  htmlFor?: string;
  /** This row's explanation, behind an ⓘ after its label. */
  info?: ReactNode;
}) {
  return (
    <PackageFieldRow id={htmlFor} label={label} info={info}>
      <div className="flex min-w-0 items-center justify-end gap-2">{children}</div>
    </PackageFieldRow>
  );
}

/** A free-form row inside a Group: the shared padding and the hairline between rows. */
export function ItemRow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <li className="pl-4">
      <div
        className={cn(
          "min-w-0 py-2.5 pr-4 [li+li_&]:border-t [li+li_&]:border-border/80",
          className,
        )}
      >
        {children}
      </div>
    </li>
  );
}

/** A small control at a row's end (a time, a number): a soft field, no frame. */
export const inputClass =
  "h-9 min-w-0 rounded-lg bg-muted/70 px-2.5 text-[15px] text-foreground outline-none focus-visible:inset-ring focus-visible:inset-ring-ring/60 disabled:opacity-60 tabular-nums";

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
    <li className="pl-4">
      <div className="pr-4 [li+li_&]:border-t [li+li_&]:border-border/80">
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
    </li>
  );
}
