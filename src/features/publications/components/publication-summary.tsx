import type { ReactNode } from "react";
import { PropertyRow } from "@/features/content/components/content-editor-view";
import {
  typeLabels,
  type PublicationAdmin,
} from "@/features/publications/hooks/use-publication-admin";
import { cn } from "@/lib/utils";

/**
 * Read-only copy of the settings the 成果設定 panel edits (類型, 年份, 出處, 連結, 作者). It shows
 * only while that panel is closed, so each value has one place to change: the panel or its sheet.
 */
export function PublicationSummary({
  admin,
  onEdit,
}: {
  admin: PublicationAdmin;
  onEdit: () => void;
}) {
  const { fields, isPaper, memberNames } = admin;
  const links = [
    fields.fullTextUrl && "全文",
    fields.codeUrl && "程式碼",
    fields.projectUrl && "網站",
    fields.progress,
  ]
    .filter(Boolean)
    .join("、");
  const authorNames = fields.authors
    .map((author) =>
      author.memberId ? (memberNames.get(author.memberId) ?? "成員") : author.externalName || "",
    )
    .filter(Boolean);
  const source = [fields.venue, fields.doi].filter(Boolean).join(" · ");

  return (
    <div className="mt-0.5 mb-6 sm:mb-8">
      <dl className="grid gap-0.5 text-[13px]">
        <PropertyRow label="類型">{typeLabels[fields.type]}</PropertyRow>
        <PropertyRow label={isPaper ? "發表年份" : "年度"}>
          <Value muted={!fields.year}>{fields.year || "未填"}</Value>
        </PropertyRow>
        {(isPaper || fields.venue || fields.doi) && (
          <PropertyRow label="出處">
            <Value muted={!source}>{source || "未填"}</Value>
          </PropertyRow>
        )}
        <PropertyRow label={isPaper ? "連結" : "連結與進度"}>
          <Value muted={!links}>{links || "未填"}</Value>
        </PropertyRow>
        <PropertyRow label={isPaper ? "作者" : "參與者"}>
          <Value muted={!authorNames.length}>
            {authorNames.length
              ? authorNames.slice(0, 3).join("、") +
                (authorNames.length > 3 ? ` 等 ${authorNames.length} 位` : "")
              : "尚未加入"}
          </Value>
        </PropertyRow>
      </dl>
      <button
        type="button"
        onClick={onEdit}
        className="mt-2 min-h-8 text-[13px] text-(--link) underline-offset-4 hover:underline"
      >
        編輯設定
      </button>
    </div>
  );
}

function Value({ children, muted }: { children: ReactNode; muted: boolean }) {
  return (
    <span className={cn("block min-w-0 truncate py-1", muted && "text-muted-foreground")}>
      {children}
    </span>
  );
}
