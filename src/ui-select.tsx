import * as Ariakit from "@ariakit/react";
import { motion, useReducedMotion } from "motion/react";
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

export function UiSelect({
  value,
  onValueChange,
  options,
  name,
  disabled,
  required,
  className,
  ...label
}: Props) {
  const reduced = useReducedMotion();
  return (
    <Ariakit.SelectProvider
      value={value}
      setValue={(next) => {
        if (
          !disabled &&
          next !== value &&
          options.some((option) => option.value === next && !option.disabled)
        )
          onValueChange(next);
      }}
    >
      {name && <input type="hidden" name={name} value={value} disabled={disabled} />}
      <Ariakit.Select
        {...label}
        disabled={disabled}
        aria-required={required}
        className={`${styles.trigger} ${className ?? ""}`}
      >
        <span>{options.find((option) => option.value === value)?.label ?? "請選擇"}</span>
        <Ariakit.SelectArrow />
      </Ariakit.Select>
      <Ariakit.SelectPopover
        sameWidth
        gutter={6}
        unmountOnHide
        className={styles.popover}
        render={
          <motion.div
            initial={{ opacity: 0, y: reduced ? 0 : -5 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0 : 0.16 }}
          />
        }
      >
        {options.map((option) => (
          <Ariakit.SelectItem
            key={option.value}
            value={option.value}
            disabled={option.disabled}
            className={styles.option}
          >
            <span>{option.label}</span>
            <Ariakit.SelectItemCheck />
          </Ariakit.SelectItem>
        ))}
      </Ariakit.SelectPopover>
    </Ariakit.SelectProvider>
  );
}
