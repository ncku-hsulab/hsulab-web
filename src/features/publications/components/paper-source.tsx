import { useRef, useState } from "react";
import { ArrowUpRight, BadgeCheck, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  messages,
  type PublicationAdmin,
} from "@/features/publications/hooks/use-publication-admin";
import { findDoiByTitle } from "@/features/publications/server/publication-admin.functions";
import { Field } from "./field";

type TitleSearch = Awaited<ReturnType<typeof findDoiByTitle>> | { state: "searching" };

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
  return (
    <div className="grid gap-4">
      <div className="grid gap-4">
        <Field label="期刊或會議名稱" htmlFor="publication-venue">
          <Input
            id="publication-venue"
            value={fields.venue}
            onChange={(event) => fields.setVenue(event.target.value)}
            required={isPaper}
            maxLength={300}
            disabled={locked}
          />
        </Field>
        <div className="grid gap-1.5">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-[1fr_1fr_2fr]">
            <Field label="卷" htmlFor="publication-volume">
              <Input
                id="publication-volume"
                value={fields.volume}
                onChange={(event) => fields.setVolume(event.target.value)}
                maxLength={40}
                placeholder="65"
                disabled={locked}
                className="font-mono text-sm"
              />
            </Field>
            <Field label="期" htmlFor="publication-issue">
              <Input
                id="publication-issue"
                value={fields.issue}
                onChange={(event) => fields.setIssue(event.target.value)}
                maxLength={40}
                placeholder="5"
                disabled={locked}
                className="font-mono text-sm"
              />
            </Field>
            <Field label="頁碼" htmlFor="publication-pages" className="col-span-2 sm:col-span-1">
              <Input
                id="publication-pages"
                value={fields.pages}
                onChange={(event) => fields.setPages(event.target.value)}
                maxLength={40}
                placeholder="897–899"
                disabled={locked}
                className="font-mono text-sm"
              />
            </Field>
          </div>
          <p className="text-xs text-pretty text-muted-foreground">
            皆為選填，依原文填寫；會帶進公開頁出處、APA 與 BibTeX。
          </p>
        </div>
        <Field
          label="DOI（選填）"
          htmlFor="publication-doi"
          hint="未經核對的 DOI 不會在公開頁變成連結；不需 DOI 的會議論文可留空。"
        >
          <div className="flex gap-2">
            <Input
              ref={doiInput}
              id="publication-doi"
              value={fields.doi}
              onChange={(event) => {
                fields.setDoi(event.target.value);
                fields.setDoiPaper(null);
              }}
              placeholder="10.xxxx/xxxxx"
              maxLength={255}
              disabled={locked}
              className="font-mono text-sm"
            />
            <Button
              type="button"
              variant="outline"
              disabled={busy || searching || !fields.doi}
              onClick={() => void actions.lookupDoi()}
            >
              {busy ? <Loader2 className="animate-spin" /> : <Search />}
              查詢
            </Button>
          </div>
        </Field>
      </div>
      {isPaper && item?.status !== "PUBLISHED" && (
        <div className="grid gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 justify-self-start"
            disabled={busy || searching || title.length < 4}
            onClick={() => void searchTitle()}
          >
            {searching ? (
              <Loader2 className="animate-spin motion-reduce:animate-none" />
            ) : (
              <Search />
            )}
            依標題搜尋 DOI
          </Button>
          {title.length < 4 && <p className="text-xs text-muted-foreground">請先填寫成果標題。</p>}
          {result && (
            <output className="block text-sm text-muted-foreground">
              {result.state === "searching"
                ? "正在查詢 Crossref…"
                : result.state === "ready"
                  ? result.papers.length
                    ? "請比對標題、作者與出處，再採用 DOI。"
                    : "Crossref 找不到可用的候選。"
                  : result.state === "NOT_FOUND"
                    ? "Crossref 找不到可用的候選。"
                    : messages[result.state]}
            </output>
          )}
          {result?.state === "ready" && result.papers.length > 0 && (
            <ul aria-label="DOI 搜尋結果" className="grid gap-2">
              {result.papers.map((candidate) => (
                <li
                  key={candidate.doi}
                  className="grid min-w-0 gap-1 rounded-xl border p-3 text-sm"
                >
                  <p className="font-medium [overflow-wrap:anywhere]">{candidate.title}</p>
                  <p className="text-muted-foreground">
                    {candidate.year} · {candidate.venue}
                  </p>
                  <p className="[overflow-wrap:anywhere]">{candidate.authors.join(", ")}</p>
                  <p className="font-mono text-xs [overflow-wrap:anywhere]">{candidate.doi}</p>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-1 min-h-11 justify-self-start"
                    aria-label={`採用 DOI ${candidate.doi}`}
                    disabled={locked}
                    onClick={() => {
                      fields.setDoi(candidate.doi);
                      fields.setDoiPaper(candidate);
                      setSearch(null);
                      doiInput.current?.focus();
                    }}
                  >
                    採用 DOI
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {paper && (
        <section
          aria-label="Crossref 來源資料"
          className="rounded-2xl border border-primary/20 bg-accent/40 p-4"
        >
          <p className="text-xs text-muted-foreground">Crossref 來源資料 · 請與原文核對</p>
          <h3 className="mt-1.5 font-medium text-pretty">{paper.title}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {[
              paper.year,
              paper.venue,
              paper.volume && `卷 ${paper.volume}`,
              paper.issue && `期 ${paper.issue}`,
              paper.pages && `頁 ${paper.pages}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className="mt-1 text-sm">{paper.authors.join(", ")}</p>
          {paper.type === null && (
            <p className="mt-2 text-xs text-muted-foreground">
              Crossref 將此筆登錄為書籍章節。若它是會議論文，請確認成果類型。
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {item?.status !== "PUBLISHED" && (
              <Button
                type="button"
                size="sm"
                disabled={busy || searching}
                onClick={() => void actions.applyDoiSuggestion()}
              >
                填入建議資料
              </Button>
            )}
            {item && !item.doiVerified && !dirty && paper.doi === item.doi && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy || searching}
                onClick={() => void actions.verifyDoi()}
              >
                <BadgeCheck />
                確認核對此 DOI
              </Button>
            )}
            <Button type="button" size="sm" variant="ghost" asChild>
              <a
                href={`https://api.crossref.org/works/${encodeURIComponent(paper.doi)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Crossref 原始紀錄
                <ArrowUpRight />
              </a>
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
