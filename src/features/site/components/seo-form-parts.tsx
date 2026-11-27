import { useId, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { InfoTip } from "@/features/booking/components/info-tip";
import { Notice } from "@/features/workspace/components/page-layout";
import { Segmented } from "@/features/workspace/components/segmented";
import type { SiteLocale } from "@/lib/i18n/locales";

export const localeOptions = [
  { value: "zh", label: "中文" },
  { value: "en", label: "English" },
] as const satisfies readonly { value: SiteLocale; label: string }[];

export function LocaleTabs({
  value,
  onChange,
}: {
  value: SiteLocale;
  onChange: (value: SiteLocale) => void;
}) {
  return <Segmented label="語言" value={value} options={localeOptions} onChange={onChange} />;
}

export const errorMessages: Record<string, string> = {
  FORBIDDEN: "需要網站管理員權限。",
  INVALID: "有欄位格式不正確，請檢查後再儲存。",
  TOO_LARGE: "圖片超過 8 MB。",
  UNSUPPORTED: "只接受 JPEG、PNG 或 WebP 圖片。",
  UNAVAILABLE: "暫時無法儲存，請稍後再試。",
};

const fieldClass =
  "w-full rounded-xl bg-muted/45 px-3.5 py-2.5 text-[15px] text-foreground outline-none ring-1 ring-transparent transition-shadow placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring";

/**
 * A labelled text field with a live count. Past the recommended length the count turns to the
 * warning colour (search results cut it off there); the hard limit is enforced by maxLength.
 */
export function CountedField({
  label,
  value,
  onChange,
  recommended,
  limit,
  multiline,
  info,
  lang,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  recommended: number;
  limit: number;
  multiline?: boolean;
  info?: ReactNode;
  lang?: string;
}) {
  const id = useId();
  const count = Array.from(value).length;
  const over = count > recommended;
  return (
    <div className="grid gap-1.5">
      <div className="flex min-h-7 items-center gap-0.5 px-1">
        <label htmlFor={id} className="text-[13px] font-medium text-muted-foreground">
          {label}
        </label>
        {info && (
          <InfoTip label={`${label}說明`} className="-my-1">
            {info}
          </InfoTip>
        )}
        <span
          aria-live="polite"
          className={cn(
            "ml-auto font-mono text-[12px] tabular-nums",
            over ? "font-medium text-warning" : "text-muted-foreground",
          )}
        >
          {count}／{recommended}
          <span className="sr-only">{over ? "，超過建議長度" : ""}</span>
        </span>
      </div>
      {multiline ? (
        <textarea
          id={id}
          lang={lang}
          value={value}
          maxLength={limit}
          rows={3}
          onChange={(event) => onChange(event.target.value)}
          className={cn(fieldClass, "min-h-24 resize-none leading-relaxed field-sizing-content")}
        />
      ) : (
        <input
          id={id}
          lang={lang}
          value={value}
          maxLength={limit}
          onChange={(event) => onChange(event.target.value)}
          className={cn(fieldClass, "h-11 py-0")}
        />
      )}
    </div>
  );
}

/** A plain text field with its label above, for names and addresses. */
export function TextField({
  label,
  value,
  onChange,
  limit,
  inputMode,
  lang,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  limit: number;
  inputMode?: "url" | "text";
  lang?: string;
  placeholder?: string;
}) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="px-1 text-[13px] font-medium text-muted-foreground">
        {label}
      </label>
      <input
        id={id}
        lang={lang}
        value={value}
        maxLength={limit}
        inputMode={inputMode}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className={cn(fieldClass, "h-11 py-0", inputMode === "url" && "font-mono text-[14px]")}
      />
    </div>
  );
}

/**
 * Short terms as removable chips; Enter or a comma adds what was typed. Used for keywords and
 * other names (NCKU).
 */
export function TermsField({
  label,
  values,
  onChange,
  max,
  limit,
  info,
}: {
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
  max: number;
  limit: number;
  info?: ReactNode;
}) {
  const id = useId();
  const [draft, setDraft] = useState("");
  const add = () => {
    const term = draft.replace(/\s+/g, " ").trim();
    setDraft("");
    if (term && !values.includes(term) && values.length < max) onChange([...values, term]);
  };
  return (
    <div className="grid gap-1.5">
      <div className="flex min-h-7 items-center gap-0.5 px-1">
        <label htmlFor={id} className="text-[13px] font-medium text-muted-foreground">
          {label}
        </label>
        {info && (
          <InfoTip label={`${label}說明`} className="-my-1">
            {info}
          </InfoTip>
        )}
        <span className="ml-auto font-mono text-[12px] text-muted-foreground tabular-nums">
          {values.length}／{max}
        </span>
      </div>
      <div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-xl bg-muted/45 px-2 py-1.5 focus-within:ring-2 focus-within:ring-ring">
        {values.map((value) => (
          <span
            key={value}
            className="inline-flex h-8 items-center gap-1 rounded-full bg-card pr-1 pl-3 text-[14px] shadow-soft"
          >
            {value}
            <button
              type="button"
              aria-label={`移除「${value}」`}
              onClick={() => onChange(values.filter((item) => item !== value))}
              className="grid size-6 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          maxLength={limit}
          disabled={values.length >= max}
          placeholder={values.length >= max ? "" : "輸入後按 Enter"}
          onChange={(event) => setDraft(event.target.value.replace(/[,，、]/g, ""))}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter" || event.key === "," || event.key === "，") {
              event.preventDefault();
              add();
            } else if (event.key === "Backspace" && !draft && values.length)
              onChange(values.slice(0, -1));
          }}
          onBlur={add}
          className="h-8 min-w-32 flex-1 bg-transparent px-1.5 text-[14px] outline-none placeholder:text-muted-foreground"
        />
      </div>
    </div>
  );
}

/** A titled set of fields, its explanation behind an ⓘ; no surface of its own. */
export function FieldSet({
  title,
  info,
  children,
}: {
  title: string;
  info?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid gap-3">
      <div className="flex min-h-7 items-center gap-0.5 px-1">
        <h3 id={id} className="text-[15px] font-semibold">
          {title}
        </h3>
        {info && (
          <InfoTip label={`${title}說明`} className="-my-1">
            {info}
          </InfoTip>
        )}
      </div>
      {children}
    </section>
  );
}

/** Save and reset for one section; save stays off until something changed. */
export function SectionActions({
  dirty,
  busy,
  error,
  canReset,
  onSave,
  onReset,
  onRevert,
}: {
  dirty: boolean;
  busy: boolean;
  error: string | null;
  canReset: boolean;
  onSave: () => void;
  onReset: () => void;
  onRevert: () => void;
}) {
  return (
    <div className="grid gap-3">
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex flex-wrap items-center gap-2">
        {canReset && (
          <Button variant="ghost" disabled={busy} onClick={onReset}>
            恢復預設
          </Button>
        )}
        <div className="ml-auto flex gap-2">
          {dirty && (
            <Button variant="ghost" disabled={busy} onClick={onRevert}>
              取消變更
            </Button>
          )}
          <Button disabled={!dirty || busy} onClick={onSave}>
            {busy ? "儲存中…" : "儲存"}
          </Button>
        </div>
      </div>
    </div>
  );
}
