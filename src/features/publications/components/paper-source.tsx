import { ArrowUpRight, BadgeCheck, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type PublicationAdmin } from "@/features/publications/hooks/use-publication-admin";
import { Field } from "./field";

export function PaperSource({ admin }: { admin: PublicationAdmin }) {
  const { item, fields, busy, dirty, isPaper, actions } = admin;
  const locked = busy || item?.status === "PUBLISHED";
  const paper = fields.doiPaper;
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
        <Field
          label="DOI（選填）"
          htmlFor="publication-doi"
          hint="未經核對的 DOI 不會在公開頁變成連結；不需 DOI 的會議論文可留空。"
        >
          <div className="flex gap-2">
            <Input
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
              disabled={busy || !fields.doi}
              onClick={() => void actions.lookupDoi()}
            >
              {busy ? <Loader2 className="animate-spin" /> : <Search />}
              查詢
            </Button>
          </div>
        </Field>
      </div>
      {paper && (
        <section
          aria-label="Crossref 來源資料"
          className="rounded-2xl border border-primary/20 bg-accent/40 p-4"
        >
          <p className="text-xs text-muted-foreground">Crossref 來源資料 · 請與原文核對</p>
          <h3 className="mt-1.5 font-medium text-pretty">{paper.title}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {paper.year} · {paper.venue}
          </p>
          <p className="mt-1 text-sm">{paper.authors.join(", ")}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {item?.status !== "PUBLISHED" && (
              <Button
                type="button"
                size="sm"
                disabled={busy}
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
                disabled={busy}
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
