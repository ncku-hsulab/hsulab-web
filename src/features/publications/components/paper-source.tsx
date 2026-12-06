import { useRef, useState } from "react";
import { ArrowUpRight, BadgeCheck, Search } from "lucide-react";
import { Input } from "@ncku-hsulab/ui/input";
import {
  ActionRow,
  FieldRow,
  insetControl,
  NavigationRow,
  RowButton,
  Section,
  ValueRow,
} from "@ncku-hsulab/ui/list";
import {
  messages,
  type PublicationAdmin,
} from "@/features/publications/hooks/use-publication-admin";
import { findDoiByTitle } from "@/features/publications/server/publication-admin.functions";
import { cn } from "@/lib/utils";

type TitleSearch = Awaited<ReturnType<typeof findDoiByTitle>> | { state: "searching" };

/** 出處與 DOI: the venue and its volume, issue and pages, the DOI and finding it on Crossref. */
export function PaperSource({ admin }: { admin: PublicationAdmin }) {
  const { item, fields, busy, dirty, isPaper, actions } = admin;
  const doiInput = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState<{ title: string; result: TitleSearch } | null>(null);
  const title = fields.title.trim();
  const result = search?.title === title ? search.result : null;
  const searching = search?.result.state === "searching";
  const locked = busy || item?.status === "PUBLISHED";
  const paper = fields.doiPaper;

  async function searchTitle() {
    setSearch({ title, result: { state: "searching" } });
    try {
      setSearch({ title, result: await findDoiByTitle({ data: { title } }) });
    } catch {
      setSearch({ title, result: { state: "UNAVAILABLE" } });
    }
  }
  // Sample values only where they can be typed; a locked empty field must not look filled.
  const sample = (value: string) => (locked ? undefined : value);
  const resultLine =
    result &&
    (result.state === "searching"
      ? "正在查詢 Crossref…"
      : result.state === "ready"
        ? result.papers.length
          ? "比對標題、作者與出處後再採用。"
          : "Crossref 找不到可用的候選。"
        : result.state === "NOT_FOUND"
          ? "Crossref 找不到可用的候選。"
          : messages[result.state]);
  const short = cn(insetControl, "text-right font-mono text-sm");

  return (
    <>
      <Section caption="出處" footer="卷期頁碼選填，用於公開頁出處與引用格式。">
        <FieldRow id="publication-venue" label="期刊或會議" stacked>
          <Input
            id="publication-venue"
            value={fields.venue}
            onChange={(event) => fields.setVenue(event.target.value)}
            required={isPaper}
            maxLength={300}
            disabled={locked}
            title={fields.venue || undefined}
            className={insetControl}
          />
        </FieldRow>
        <FieldRow id="publication-volume" label="卷">
          <Input
            id="publication-volume"
            value={fields.volume}
            onChange={(event) => fields.setVolume(event.target.value)}
            maxLength={40}
            placeholder={sample("65")}
            disabled={locked}
            className={short}
          />
        </FieldRow>
        <FieldRow id="publication-issue" label="期">
          <Input
            id="publication-issue"
            value={fields.issue}
            onChange={(event) => fields.setIssue(event.target.value)}
            maxLength={40}
            placeholder={sample("5")}
            disabled={locked}
            className={short}
          />
        </FieldRow>
        <FieldRow id="publication-pages" label="頁碼">
          <Input
            id="publication-pages"
            value={fields.pages}
            onChange={(event) => fields.setPages(event.target.value)}
            maxLength={40}
            placeholder={sample("897–899")}
            disabled={locked}
            className={short}
          />
        </FieldRow>
      </Section>

      <Section
        caption="DOI"
        info="未經核對的 DOI 不會在公開頁成為連結；沒有 DOI 可留空。"
        footer={isPaper && !locked && title.length < 4 ? "填寫標題後可依標題搜尋。" : undefined}
      >
        <FieldRow id="publication-doi" label="DOI" stacked>
          {/* The lookup sits inside the field it reads, like a search box. */}
          <span className="flex min-w-0 items-center gap-2">
            <input
              ref={doiInput}
              id="publication-doi"
              value={fields.doi}
              onChange={(event) => {
                fields.setDoi(event.target.value);
                fields.setDoiPaper(null);
              }}
              placeholder={sample("10.xxxx/xxxxx")}
              maxLength={255}
              disabled={locked}
              spellCheck={false}
              autoCapitalize="none"
              title={fields.doi || undefined}
              className={cn(insetControl, "flex-1 font-mono text-sm")}
            />
            <RowButton
              label="查詢這個 DOI"
              busy={busy}
              disabled={busy || searching || !fields.doi}
              onClick={() => void actions.lookupDoi()}
            >
              查詢
            </RowButton>
          </span>
        </FieldRow>
        {isPaper && item?.status !== "PUBLISHED" && (
          <ActionRow
            icon={Search}
            label="依標題搜尋 DOI"
            busy={searching}
            disabled={busy || searching || title.length < 4}
            onClick={() => void searchTitle()}
          />
        )}
      </Section>

      {resultLine && (
        <Section caption="搜尋結果" footer={resultLine}>
          {result?.state === "ready" &&
            result.papers.map((candidate) => (
              <ValueRow
                key={candidate.doi}
                label={<span className="[overflow-wrap:anywhere]">{candidate.title}</span>}
                detail={
                  <>
                    <span className="block">
                      {candidate.year} · {candidate.venue}
                    </span>
                    <span className="block">{candidate.authors.join(", ")}</span>
                    <span className="block font-mono text-xs">{candidate.doi}</span>
                  </>
                }
                trailing={
                  <RowButton
                    label={`採用 DOI ${candidate.doi}`}
                    disabled={locked}
                    onClick={() => {
                      fields.setDoi(candidate.doi);
                      fields.setDoiPaper(candidate);
                      setSearch(null);
                      doiInput.current?.focus();
                    }}
                  >
                    採用
                  </RowButton>
                }
              />
            ))}
        </Section>
      )}

      {paper && (
        <Section
          caption="Crossref 資料"
          info="請與原文核對後再填入。"
          footer={
            paper.type === null
              ? "Crossref 登錄為書籍章節；若是會議論文，請確認成果類型。"
              : undefined
          }
        >
          <ValueRow
            label={<span className="[overflow-wrap:anywhere]">{paper.title}</span>}
            detail={
              <>
                <span className="block">
                  {[
                    paper.year,
                    paper.venue,
                    paper.volume && `卷 ${paper.volume}`,
                    paper.issue && `期 ${paper.issue}`,
                    paper.pages && `頁 ${paper.pages}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                <span className="block">{paper.authors.join(", ")}</span>
              </>
            }
          />
          {item?.status !== "PUBLISHED" && (
            <ActionRow
              label="填入建議資料"
              disabled={busy || searching}
              onClick={() => void actions.applyDoiSuggestion()}
            />
          )}
          {item && !item.doiVerified && !dirty && paper.doi === item.doi && (
            <ActionRow
              icon={BadgeCheck}
              label="確認核對此 DOI"
              disabled={busy || searching}
              onClick={() => void actions.verifyDoi()}
            />
          )}
          <NavigationRow
            icon={ArrowUpRight}
            title="Crossref 原始紀錄"
            href={`https://api.crossref.org/works/${encodeURIComponent(paper.doi)}`}
            external
          />
        </Section>
      )}
    </>
  );
}
