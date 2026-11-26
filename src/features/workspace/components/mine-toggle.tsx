import { useId } from "react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

/** 「只看我的」: narrows a content list to items the viewer authors. Sits inline with filters. */
export function MineToggle({
  checked,
  onCheckedChange,
  disabled,
  className,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <span
      className={cn(
        "flex h-9 shrink-0 items-center gap-2 px-1 text-sm whitespace-nowrap pointer-coarse:h-10",
        checked ? "text-foreground" : "text-muted-foreground",
        className,
      )}
    >
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} />
      <label htmlFor={id} className="cursor-pointer select-none">
        只看我的
      </label>
    </span>
  );
}
