import {
  BookMarked,
  CalendarDays,
  FlaskConical,
  Globe2,
  History,
  Link2,
  UsersRound,
} from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { ChoiceRows } from "@ncku-hsulab/ui/choice-rows";
import { Input } from "@ncku-hsulab/ui/input";
import { FieldRow, insetControl, NavigationRow, Section, ValueRow } from "@ncku-hsulab/ui/list";
import { StackPanel, type NavStack } from "@ncku-hsulab/ui/navigation/nav-stack";
import { cn } from "@/lib/utils";
import {
  typeLabels,
  type PublicationAdmin,
  type PublicationType,
} from "@/features/publications/hooks/use-publication-admin";
import { formatTaipei } from "@/features/workspace/lib/format-date";
import { SlugField } from "@/features/workspace/components/slug-field";
import { hasLevel } from "@/features/auth/lib/website-level";
import { publicationSlugBase } from "@/lib/public-slug";
import { PaperSource } from "./paper-source";
import { Authors } from "./authors-editor";

export type View = "type" | "year" | "progress" | "source" | "authors" | "address" | "history";

export const viewTitles: Record<View, string> = {
  type: "成果類型",
  year: "年份",
  progress: "連結與進度",
  source: "出處與 DOI",
  authors: "作者與參與者",
  address: "公開網址",
  history: "操作紀錄",
};

export const historyNames: Record<string, string> = {
  create: "建立",
  update: "更新",
  publish: "發布",
  unpublish: "下架",
  "operator-import": "匯入書目",
  showcase: "收錄至公開成果",
  unshowcase: "取消收錄",
  "link-author": "關聯作者",
  "unlink-author": "取消作者關聯",
  "claim-author": "申請認領作者",
  "cancel-claim": "取消認領申請",
  "approve-claim": "核准認領",
  "decline-claim": "婉拒認領",
};

/**
 * The editor's settings, iOS Settings style: grouped rows with their values, each opening its
 * own page that slides in. The same component fills the desktop panel and the phone sheet.
 */
export function PublicationSettings({
  admin,
  stack,
  scroller,
  onClose,
}: {
  admin: PublicationAdmin;
  /** The open settings page (empty: the list); the editor owns it, so a property row can open one. */
  stack: NavStack<View>;
  /** The panel or sheet that scrolls the pages, so each keeps its position. */
  scroller?: RefObject<HTMLElement | null>;
  /** The phone sheet's ✕; the desktop panel has its own toggle. */
  onClose?: () => void;
}) {
  const { item, fields, isPaper, readOnly } = admin;
  const open = stack.push;
  const linkSummary = [
    fields.fullTextUrl && "全文",
    fields.codeUrl && "程式碼",
    fields.projectUrl && "網站",
    fields.progress,
  ]
    .filter(Boolean)
    .join("、");
  const authorCount = fields.authors.filter(
    (author) => author.memberId || author.externalName,
  ).length;

  const root = (
    <>
      <Section caption="屬性">
        <NavigationRow
          icon={FlaskConical}
          title="類型"
          value={typeLabels[fields.type]}
          onClick={() => open("type")}
        />
        <NavigationRow
          icon={CalendarDays}
          title={isPaper ? "發表年份" : "年度"}
          value={fields.year || "未填"}
          onClick={() => open("year")}
        />
        <NavigationRow
          icon={Globe2}
          title="連結與進度"
          value={linkSummary || "未填"}
          onClick={() => open("progress")}
        />
        {(isPaper || fields.venue || fields.doi) && (
          <NavigationRow
            icon={BookMarked}
            title="出處"
            value={fields.venue || "未填"}
            onClick={() => open("source")}
            tour="publication-source"
          />
        )}
      </Section>
      <Section caption="人員">
        <NavigationRow
          icon={UsersRound}
          title={isPaper ? "作者" : "參與者"}
          value={authorCount ? `${authorCount} 位` : "尚未加入"}
          onClick={() => open("authors")}
        />
      </Section>
      {item && (
        <Section caption="紀錄">
          {hasLevel(admin.viewer?.level, "editor") && (
            <NavigationRow
              icon={Link2}
              title="公開網址"
              value={fields.slug}
              mono
              truncate="middle"
              onClick={() => open("address")}
            />
          )}
          <NavigationRow
            icon={History}
            title="操作紀錄"
            value={`${item.history.length} 筆`}
            onClick={() => open("history")}
          />
        </Section>
      )}
    </>
  );

  const detail = (view: View): ReactNode => {
    switch (view) {
      case "type":
        return (
          <Section label="成果類型">
            <ChoiceRows
              name="publication-type"
              value={fields.type}
              options={(Object.entries(typeLabels) as [PublicationType, string][]).map(
                ([value, label]) => ({ value, label, disabled: readOnly }),
              )}
              onChange={(value) => fields.changeType(value)}
            />
          </Section>
        );
      case "year":
        return (
          <Section label={isPaper ? "發表年份" : "年度"}>
            <FieldRow id="publication-year" label={isPaper ? "發表年份" : "年度"}>
              <Input
                id="publication-year"
                type="number"
                inputMode="numeric"
                min={1800}
                max={2100}
                value={fields.year}
                onChange={(event) => fields.setYear(event.target.value)}
                required
                disabled={readOnly}
                className={cn(insetControl, "text-right tabular-nums")}
              />
            </FieldRow>
          </Section>
        );
      case "progress":
        return (
          <>
            <Section
              caption="連結"
              footer="全文：官方 PDF 或出版社頁面；沒有 DOI 時也會顯示，並帶進引用。"
            >
              <FieldRow id="publication-full-text" label="全文或出版頁" stacked>
                <Input
                  id="publication-full-text"
                  type="url"
                  value={fields.fullTextUrl}
                  maxLength={2048}
                  disabled={readOnly}
                  onChange={(event) => fields.setFullTextUrl(event.target.value)}
                  placeholder="https://"
                  className={insetControl}
                />
              </FieldRow>
              <FieldRow id="publication-code" label="程式碼" stacked>
                <Input
                  id="publication-code"
                  type="url"
                  value={fields.codeUrl}
                  maxLength={2048}
                  disabled={readOnly}
                  onChange={(event) => fields.setCodeUrl(event.target.value)}
                  placeholder="https://github.com/…"
                  className={insetControl}
                />
              </FieldRow>
              <FieldRow
                id="publication-url"
                label={fields.type === "PROJECT" ? "計畫網站" : "應用或專案網站"}
                stacked
              >
                <Input
                  id="publication-url"
                  type="url"
                  value={fields.projectUrl}
                  maxLength={2048}
                  disabled={readOnly}
                  onChange={(event) => fields.setProjectUrl(event.target.value)}
                  placeholder="https://"
                  className={insetControl}
                />
              </FieldRow>
            </Section>
            <Section caption="進度">
              <FieldRow id="publication-progress" label="目前階段" stacked>
                <Input
                  id="publication-progress"
                  value={fields.progress}
                  maxLength={200}
                  disabled={readOnly}
                  onChange={(event) => fields.setProgress(event.target.value)}
                  placeholder="純文字"
                  className={insetControl}
                />
              </FieldRow>
            </Section>
          </>
        );
      case "source":
        return <PaperSource admin={admin} />;
      case "authors":
        return <Authors admin={admin} />;
      case "address":
        return item ? (
          <SlugField
            label="公開網址"
            prefix="/zh/publications/"
            value={fields.slug}
            onChange={fields.setSlug}
            suggestion={publicationSlugBase(
              {
                year: Number(fields.year) || item.year,
                title: fields.title,
                titleEn: fields.english.titleEn,
              },
              item.id,
            )}
            suggestionLabel="依標題"
            disabled={readOnly}
          />
        ) : null;
      case "history":
        return (
          <Section label="操作紀錄">
            {item?.history.map((event, index) => (
              <ValueRow
                key={`${event.version}:${index}`}
                label={historyNames[event.action] ?? event.action}
                detail={`版本 ${event.version}`}
                value={
                  <time dateTime={event.createdAt} className="text-[13px] tabular-nums">
                    {formatTaipei(event.createdAt, "short")}
                  </time>
                }
              />
            ))}
          </Section>
        );
    }
  };

  const view = stack.top ?? null;
  return (
    <StackPanel
      title="成果設定"
      pageTitle={view ? viewTitles[view] : null}
      pageKey={view ?? "root"}
      motion={stack.motion}
      onBack={stack.back}
      onClose={onClose}
      scroller={scroller}
    >
      {view ? detail(view) : root}
    </StackPanel>
  );
}
