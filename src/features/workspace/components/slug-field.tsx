import { useId } from "react";
import { Wand2 } from "lucide-react";
import { InfoTip } from "@/features/booking/components/info-tip";
import { SLUG_MAX, slugProblem } from "@/lib/public-slug";

const problems = {
  INVALID: `只能用小寫英文、數字與連字號（-），最多 ${SLUG_MAX} 字。`,
  RESERVED: "這個網址是保留字，請換一個。",
} as const;

/**
 * The editable part of a public address (/zh/members/<slug>). Problems show as the person
 * types; uniqueness is the server's answer on save.
 */
export function SlugField({
  label,
  prefix,
  value,
  onChange,
  suggestion,
  suggestionLabel,
  disabled,
}: {
  label: string;
  /** The fixed part before the slug, e.g. "/zh/members/". */
  prefix: string;
  value: string;
  onChange: (value: string) => void;
  /** What the server would generate; offered when it differs. */
  suggestion?: string;
  suggestionLabel?: string;
  disabled?: boolean;
}) {
  const id = useId();
  const problem = value ? slugProblem(value) : "INVALID";
  return (
    <div className="grid gap-1.5">
      <div className="flex min-h-7 items-center gap-0.5 px-1">
        <label htmlFor={id} className="text-[13px] font-medium text-muted-foreground">
          {label}
        </label>
        <InfoTip label={`${label}說明`} className="-my-1">
          <p>
            公開頁的網址。改了之後，舊網址仍會自動轉到新網址，已分享的連結不會失效；但搜尋結果需要一段時間才會更新，請不要經常更改。
          </p>
        </InfoTip>
      </div>
      <div className="flex min-h-11 items-center rounded-xl bg-muted/45 pr-1 pl-3.5 focus-within:ring-2 focus-within:ring-ring">
        <span className="shrink-0 font-mono text-[13px] text-muted-foreground">{prefix}</span>
        <input
          id={id}
          value={value}
          maxLength={80}
          disabled={disabled}
          spellCheck={false}
          autoCapitalize="none"
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? `${id}-problem` : undefined}
          onChange={(event) => onChange(event.target.value.toLowerCase().replace(/\s+/g, "-"))}
          className="h-10 min-w-0 flex-1 bg-transparent font-mono text-[14px] outline-none"
        />
        {suggestion && suggestion !== value && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange(suggestion)}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-2.5 text-[12.5px] text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <Wand2 className="size-3.5" aria-hidden />
            {suggestionLabel ?? "自動產生"}
          </button>
        )}
      </div>
      {problem && (
        <p id={`${id}-problem`} className="px-1 text-[12.5px] text-warning">
          {problems[problem]}
        </p>
      )}
    </div>
  );
}
