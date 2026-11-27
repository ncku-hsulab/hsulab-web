import { Segmented } from "@/features/workspace/components/segmented";

const scopes = [
  { value: "mine", label: "我的" },
  { value: "all", label: "全部" },
] as const;

/** Narrows a content list to items the viewer authors (「我的」, the default) or shows everyone's. */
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
  return (
    <Segmented
      label="顯示範圍"
      className={className}
      value={checked ? "mine" : "all"}
      options={scopes}
      onChange={(next) => {
        if (!disabled) onCheckedChange(next === "mine");
      }}
    />
  );
}

/** Lists open on the viewer's own items; pages have no authors, so they always show all. */
export const defaultMine = (kind: string) => kind === "blog" || kind === "news";
