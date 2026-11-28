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
      {/* The fixed part sits on its own line and the slug wraps, so a narrow panel never
          clips the address. Spaces and line breaks become hyphens, so it stays one line. */}
      <div className="grid min-w-0 gap-0.5 rounded-xl bg-muted/45 px-3.5 py-2 focus-within:bg-muted/60 focus-within:ring-2 focus-within:ring-ring/40">
        <span
          aria-hidden
          className="font-mono text-[12px] leading-5 text-muted-foreground [overflow-wrap:anywhere]"
        >
          {prefix}
        </span>
        <textarea
          id={id}
          value={value}
          rows={1}
          maxLength={80}
          disabled={disabled}
          spellCheck={false}
          autoCapitalize="none"
          autoComplete="off"
          aria-invalid={problem ? true : undefined}
          aria-describedby={[`${id}-prefix`, problem && `${id}-problem`].filter(Boolean).join(" ")}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
          }}
          onChange={(event) => onChange(event.target.value.toLowerCase().replace(/\s+/g, "-"))}
          className="min-h-6 w-full resize-none bg-transparent font-mono text-[14px] leading-6 break-all outline-none [field-sizing:content] disabled:text-foreground/75"
        />
        <span id={`${id}-prefix`} className="sr-only">
          網址開頭為 {prefix}
        </span>
      </div>
      {suggestion && suggestion !== value && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange(suggestion)}
          title={suggestion}
          className="inline-flex h-8 max-w-full items-center gap-1.5 justify-self-start rounded-full px-2.5 text-[12.5px] text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:pointer-events-none disabled:opacity-60"
        >
          <Wand2 className="size-3.5 shrink-0" aria-hidden />
          <span className="shrink-0">{suggestionLabel ?? "自動產生"}</span>
          <span className="min-w-0 truncate font-mono text-[12px] text-muted-foreground/80">
            {suggestion}
          </span>
        </button>
      )}
      {problem && (
        <p id={`${id}-problem`} className="px-1 text-[12.5px] text-warning">
          {problems[problem]}
        </p>
      )}
    </div>
  );
}
