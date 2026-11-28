import {
  BookMarked,
  CalendarDays,
  FlaskConical,
  Globe2,
  History,
  Link2,
  UsersRound,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import {
  SettingsChoices,
  SettingsGroup,
  SettingsRow,
  SettingsStack,
  useSettingsStack,
} from "@/features/workspace/components/settings-stack";
import {
  typeLabels,
  type PublicationAdmin,
  type PublicationType,
} from "@/features/publications/hooks/use-publication-admin";
import { formatTaipei } from "@/features/workspace/lib/format-date";
import { SlugField } from "@/features/workspace/components/slug-field";
import { hasLevel } from "@/features/auth/lib/website-level";
import { publicationSlugBase } from "@/lib/public-slug";
import { Field, softInput } from "./field";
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
};

export function PublicationSettings({
  admin,
  request,
  onClose,
  footer,
}: {
  admin: PublicationAdmin;
  request: { view: View; nonce: number } | null;
  onClose?: () => void;
  footer?: ReactNode;
}) {
  const { item, fields, isPaper, readOnly } = admin;
  const stack = useSettingsStack<View>();
  const [handled, setHandled] = useState<number | null>(null);
  if (request && request.nonce !== handled) {
    setHandled(request.nonce);
    if (stack.view !== request.view) stack.open(request.view);
  }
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
    <div className="grid gap-5">
      <SettingsGroup title="屬性">
        <SettingsRow
          icon={FlaskConical}
          label="類型"
          value={typeLabels[fields.type]}
          onOpen={() => stack.open("type")}
        />
        <SettingsRow
          icon={CalendarDays}
          label={isPaper ? "發表年份" : "年度"}
          value={fields.year || "未填"}
          muted={!fields.year}
          onOpen={() => stack.open("year")}
        />
        <SettingsRow
          icon={Globe2}
          label="連結與進度"
          value={linkSummary || "未填"}
          muted={!linkSummary}
          onOpen={() => stack.open("progress")}
        />
      </SettingsGroup>
      {(isPaper || fields.venue || fields.doi) && (
        <SettingsGroup title="出處">
          <SettingsRow
            icon={BookMarked}
            label="期刊與 DOI"
            value={fields.venue || "未填"}
            muted={!fields.venue}
            onOpen={() => stack.open("source")}
          />
        </SettingsGroup>
      )}
      <SettingsGroup title="人員">
        <SettingsRow
          icon={UsersRound}
          label={isPaper ? "作者" : "參與者"}
          value={authorCount ? `${authorCount} 位` : "尚未加入"}
          muted={!authorCount}
          onOpen={() => stack.open("authors")}
        />
      </SettingsGroup>
      {item && hasLevel(admin.viewer?.level, "editor") && (
        <SettingsGroup title="網址">
          <SettingsRow
            icon={Link2}
            label="公開網址"
            value={fields.slug}
            onOpen={() => stack.open("address")}
          />
        </SettingsGroup>
      )}
      {item && (
        <SettingsGroup title="紀錄">
          <SettingsRow
            icon={History}
            label="操作紀錄"
            value={`${item.history.length} 筆`}
            onOpen={() => stack.open("history")}
          />
        </SettingsGroup>
      )}
    </div>
  );

  const detail = (view: View): ReactNode => {
    switch (view) {
      case "type":
        return (
          <SettingsChoices
            label="成果類型"
            value={fields.type}
            disabled={readOnly}
            options={(Object.entries(typeLabels) as [PublicationType, string][]).map(
              ([value, label]) => ({ value, label }),
            )}
            onChange={(value) => fields.changeType(value)}
          />
        );
      case "year":
        return (
          <Field label={isPaper ? "發表年份" : "年度"} htmlFor="publication-year">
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
              className={softInput}
            />
          </Field>
        );
      case "progress":
        return (
          <div className="grid gap-4">
            <Field
              label="全文或出版頁（選填）"
              htmlFor="publication-full-text"
              hint="官方 PDF 或出版社頁面；沒有 DOI 時也會顯示，並帶進引用。"
            >
              <Input
                id="publication-full-text"
                type="url"
                value={fields.fullTextUrl}
                maxLength={2048}
                disabled={readOnly}
                onChange={(event) => fields.setFullTextUrl(event.target.value)}
                placeholder="https://"
                className={softInput}
              />
            </Field>
            <Field label="程式碼（選填）" htmlFor="publication-code">
              <Input
                id="publication-code"
                type="url"
                value={fields.codeUrl}
                maxLength={2048}
                disabled={readOnly}
                onChange={(event) => fields.setCodeUrl(event.target.value)}
                placeholder="https://github.com/…"
                className={softInput}
              />
            </Field>
            <Field label="進度（純文字）" htmlFor="publication-progress">
              <Input
                id="publication-progress"
                value={fields.progress}
                maxLength={200}
                disabled={readOnly}
                onChange={(event) => fields.setProgress(event.target.value)}
                placeholder="填寫目前階段"
                className={softInput}
              />
            </Field>
            <Field
              label={`${fields.type === "PROJECT" ? "計畫網站" : "應用或專案網站"}（選填）`}
              htmlFor="publication-url"
            >
              <Input
                id="publication-url"
                type="url"
                value={fields.projectUrl}
                maxLength={2048}
                disabled={readOnly}
                onChange={(event) => fields.setProjectUrl(event.target.value)}
                placeholder="https://"
                className={softInput}
              />
            </Field>
          </div>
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
          <ol className="grid gap-3 border-l border-border pl-4">
            {item?.history.map((event, index) => (
              <li key={`${event.version}:${index}`} className="text-[13px]">
                <strong className="font-medium">
                  {historyNames[event.action] ?? event.action}
                </strong>
                <span className="text-muted-foreground"> · 版本 {event.version}</span>
                <time dateTime={event.createdAt} className="block text-xs text-muted-foreground">
                  {formatTaipei(event.createdAt)}（台灣時間）
                </time>
              </li>
            ))}
          </ol>
        );
    }
  };

  return (
    <SettingsStack
      title="成果設定"
      titles={viewTitles}
      view={stack.view}
      direction={stack.direction}
      onBack={stack.back}
      onClose={onClose}
      root={root}
      detail={detail}
      footer={footer}
    />
  );
}
