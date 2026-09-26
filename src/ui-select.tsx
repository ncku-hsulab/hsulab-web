import { Select } from "radix-ui";
import { Check, ChevronDown } from "lucide-react";
import type { AriaAttributes } from "react";
import styles from "./ui-select.module.css";

type Props = Pick<AriaAttributes, "aria-label" | "aria-labelledby"> & {
  value: string;
  onValueChange: (value: string) => void;
  options: readonly { value: string; label: string; disabled?: boolean }[];
  disabled?: boolean;
  name?: string;
  id?: string;
  className?: string;
  required?: boolean;
};

/** Styled select for the public site (search filters); the workspace uses shadcn Select. */
export function UiSelect({
  value,
  onValueChange,
  options,
  name,
  disabled,
  required,
  className,
  id,
  ...label
}: Props) {
  return (
    <Select.Root
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        if (
          !disabled &&
          next !== value &&
          options.some((option) => option.value === next && !option.disabled)
        )
          onValueChange(next);
      }}
    >
      {name && <input type="hidden" name={name} value={value} disabled={disabled} />}
      <Select.Trigger
        {...label}
        id={id}
        aria-required={required}
        className={`${styles.trigger} ${className ?? ""}`}
      >
        <span>{options.find((option) => option.value === value)?.label ?? "請選擇"}</span>
        <Select.Icon asChild>
          <ChevronDown aria-hidden />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          position="popper"
          sideOffset={6}
          className={styles.popover}
          style={{ width: "var(--radix-select-trigger-width)" }}
        >
          <Select.Viewport>
            {options.map((option) => (
              <Select.Item
                key={option.value}
                value={option.value}
                disabled={option.disabled}
                className={styles.option}
              >
                <Select.ItemText>{option.label}</Select.ItemText>
                <Select.ItemIndicator>
                  <Check size={14} aria-hidden />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
