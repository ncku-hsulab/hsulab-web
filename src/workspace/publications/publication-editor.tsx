import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  BadgeCheck,
  Eye,
  History,
  Loader2,
  Plus,
  Search,
  Send,
  Undo2,
  X,
} from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ContentEditor } from "../../content-editor";
import { Notice, Page, SectionCard } from "../shell/page";
import { StatusBadge } from "../status-badge";
import { typeLabels, type PublicationAdmin, type PublicationType } from "./use-publication-admin";
import { formatTaipei } from "../format-date";

function Field({
  label,
  htmlFor,
  hint,
  className,
  children,
}: {
  label: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className ? `grid gap-1.5 ${className}` : "grid gap-1.5"}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-pretty text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function PublicationEditor({ admin }: { admin: PublicationAdmin }) {
  const { item, mode, fields, isPaper, readOnly, busy, dirty, notice, actions, preview } = admin;
  const locked = busy || item?.status === "PUBLISHED";
  const bodyLabel = isPaper
    ? "成果補充說明"
    : fields.type === "RESEARCH_UPDATE"
      ? "近況與階段成果"
      : fields.type === "PROJECT"
        ? "計畫內容"
        : "研究內容";

  return (
    <Page width="wide">
      <form onSubmit={(event) => void actions.save(event)}>
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-2 text-muted-foreground"
            disabled={busy}
            onClick={() => void actions.backToList()}
          >
            <ArrowLeft />
            成果列表
          </Button>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={busy || fields.sourceOpen}
              onClick={() => void actions.preview()}
            >
              <Eye />
              預覽
            </Button>
            {(!item || item.status === "DRAFT") && (
              <Button
                type="submit"
                variant={item ? "outline" : "default"}
                disabled={busy || fields.sourceOpen || Boolean(item && !dirty)}
              >
                {busy && !item && <Loader2 className="animate-spin" />}
                {item ? "儲存變更" : "建立草稿"}
              </Button>
            )}
            {item?.status === "DRAFT" && (
              <Button
                type="button"
                disabled={busy || dirty}
                title={dirty ? "請先儲存變更再發布" : undefined}
                onClick={() => void actions.changeStatus("publish")}
              >
                <Send />
                發布
              </Button>
            )}
            {item?.status === "PUBLISHED" && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => void actions.changeStatus("unpublish")}
              >
                <Undo2 />
                下架
              </Button>
            )}
          </div>
        </div>

        <div className="mb-6">
          <p className="mb-2 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
            <span>
              {mode === "create" ? "新增" : "編輯"}
              {typeLabels[fields.type]}
            </span>
            <StatusBadge status={item?.status ?? "DRAFT"} />
            {item && <span>版本 {item.version}</span>}
            {item?.doiVerified && (
              <span className="inline-flex items-center gap-1 text-success">
                <BadgeCheck className="size-3.5" />
                DOI 已核對
              </span>
            )}
            {dirty && <span className="text-warning">· 有尚未儲存的變更</span>}
          </p>
          <label>
            <span className="sr-only">標題</span>
            <textarea
              rows={1}
              value={fields.title}
              onChange={(event) => fields.setTitle(event.target.value.replace(/\n/g, " "))}
              onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
              placeholder="成果標題"
              required
              maxLength={300}
              disabled={locked}
              className="w-full resize-none bg-transparent text-2xl leading-snug font-semibold tracking-tight outline-none [field-sizing:content] placeholder:text-muted-foreground/50 disabled:opacity-100 sm:text-[28px]"
            />
          </label>
        </div>

        {notice && (
          <Notice tone={notice.tone} className="mb-5">
            {notice.text}
          </Notice>
        )}
        {item?.status === "PUBLISHED" && (
          <Notice tone="info" className="mb-5">
            先下架才能修改；下架後公開頁會立即停止顯示。
          </Notice>
        )}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="grid min-w-0 content-start gap-6">
            <SectionCard title="內容">
              <div className="grid gap-5">
                <Field label={isPaper ? "論文摘要（選填）" : "簡介"} htmlFor="publication-summary">
                  <Textarea
                    id="publication-summary"
                    value={fields.summary}
                    onChange={(event) => fields.setSummary(event.target.value)}
                    maxLength={2000}
                    rows={3}
                    disabled={readOnly}
                  />
                </Field>
                <div className="grid gap-1.5">
                  <span id="content-body-label" className="text-sm font-medium">
                    {bodyLabel}
                  </span>
                  <ContentEditor
                    key={`${item?.id ?? "new"}:${item?.version ?? 0}`}
                    value={fields.body}
                    onChange={fields.setBody}
                    disabled={readOnly}
                    onSourceModeChange={fields.setSourceOpen}
                  />
                  {fields.sourceOpen && (
                    <Notice tone="warning">套用 HTML 來源後才能儲存或預覽。</Notice>
                  )}
                </div>
              </div>
            </SectionCard>

            <SectionCard
              title="英文版本"
              description="英文網站使用；沒填的欄位顯示原文。標題本來就是英文時可以留空。"
            >
              <div className="grid gap-5" lang="en">
                <Field label="English title" htmlFor="publication-title-en">
                  <Input
                    id="publication-title-en"
                    value={fields.english.titleEn}
                    onChange={(event) =>
                      fields.setEnglish((previous) => ({
                        ...previous,
                        titleEn: event.target.value,
                      }))
                    }
                    maxLength={300}
                    disabled={readOnly}
                  />
                </Field>
                <Field label={isPaper ? "Abstract" : "Summary"} htmlFor="publication-summary-en">
                  <Textarea
                    id="publication-summary-en"
                    value={fields.english.summaryEn}
                    onChange={(event) =>
                      fields.setEnglish((previous) => ({
                        ...previous,
                        summaryEn: event.target.value,
                      }))
                    }
                    maxLength={2000}
                    rows={3}
                    disabled={readOnly}
                  />
                </Field>
                {(!isPaper || fields.progress) && (
                  <Field label="Status" htmlFor="publication-progress-en">
                    <Input
                      id="publication-progress-en"
                      value={fields.english.progressEn}
                      onChange={(event) =>
                        fields.setEnglish((previous) => ({
                          ...previous,
                          progressEn: event.target.value,
                        }))
                      }
                      maxLength={200}
                      disabled={readOnly}
                    />
                  </Field>
                )}
                <div className="grid gap-1.5">
                  <span id="publication-body-en-label" className="text-sm font-medium">
                    Content
                  </span>
                  <ContentEditor
                    key={`${item?.id ?? "new"}:${item?.version ?? 0}:en`}
                    value={fields.english.bodyEn}
                    onChange={(bodyEn) =>
                      fields.setEnglish((previous) => ({ ...previous, bodyEn }))
                    }
                    disabled={readOnly}
                    onSourceModeChange={fields.setSourceOpen}
                    labelledBy="publication-body-en-label"
                  />
                </div>
              </div>
            </SectionCard>

            {(isPaper || fields.venue || fields.doi) && <PaperSource admin={admin} />}
            <Authors admin={admin} />
          </div>

          <aside className="grid content-start gap-6">
            <SectionCard title="屬性">
              <div className="grid gap-4">
                <Field label="成果類型" htmlFor="publication-type">
                  <Select
                    value={fields.type}
                    disabled={readOnly}
                    onValueChange={(value) => fields.changeType(value as PublicationType)}
                  >
                    <SelectTrigger id="publication-type" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(typeLabels).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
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
                  />
                </Field>
                {(!isPaper || fields.progress || fields.projectUrl) && (
                  <>
                    <Field label="進度（純文字）" htmlFor="publication-progress">
                      <Input
                        id="publication-progress"
                        value={fields.progress}
                        maxLength={200}
                        disabled={readOnly}
                        onChange={(event) => fields.setProgress(event.target.value)}
                        placeholder="填寫目前階段"
                      />
                    </Field>
                    <Field
                      label={`${fields.type === "PROJECT" ? "計畫網址" : "相關網址"}（選填）`}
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
                      />
                    </Field>
                  </>
                )}
              </div>
            </SectionCard>
            {item && (
              <Collapsible className="rounded-xl border border-border bg-card px-5 py-4">
                <CollapsibleTrigger className="flex w-full items-center justify-between text-sm font-medium">
                  <span className="flex items-center gap-2">
                    <History className="size-4 text-muted-foreground" />
                    操作紀錄
                  </span>
                  <span className="text-xs text-muted-foreground">{item.history.length} 筆</span>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <ol className="mt-4 grid gap-3 border-l border-border pl-4">
                    {item.history.map((event, index) => (
                      <li key={`${event.version}:${index}`} className="text-[13px]">
                        <strong className="font-medium">
                          {{ create: "建立", update: "更新", publish: "發布", unpublish: "下架" }[
                            event.action
                          ] ?? event.action}
                        </strong>
                        <span className="text-muted-foreground"> · 版本 {event.version}</span>
                        <time
                          dateTime={event.createdAt}
                          className="block text-xs text-muted-foreground"
                        >
                          {formatTaipei(event.createdAt)}
                          （台灣時間）
                        </time>
                      </li>
                    ))}
                  </ol>
                </CollapsibleContent>
              </Collapsible>
            )}
          </aside>
        </div>
      </form>
      <PreviewDialog admin={admin} open={preview.visible} />
    </Page>
  );
}

function PaperSource({ admin }: { admin: PublicationAdmin }) {
  const { item, fields, busy, dirty, isPaper, actions } = admin;
  const locked = busy || item?.status === "PUBLISHED";
  const paper = fields.doiPaper;
  return (
    <SectionCard
      title="出處與 DOI"
      description="未經核對的 DOI 不會在公開頁變成連結；不需 DOI 的會議論文可留空。"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="期刊或會議名稱" htmlFor="publication-venue" className="sm:col-span-2">
          <Input
            id="publication-venue"
            value={fields.venue}
            onChange={(event) => fields.setVenue(event.target.value)}
            required={isPaper}
            maxLength={300}
            disabled={locked}
          />
        </Field>
        <Field label="DOI（選填）" htmlFor="publication-doi" className="sm:col-span-2">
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
          className="mt-4 rounded-lg border border-primary/20 bg-accent/40 p-4"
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
    </SectionCard>
  );
}

function Authors({ admin }: { admin: PublicationAdmin }) {
  const { item, fields, busy, isPaper, members, people, actions } = admin;
  const locked = busy || item?.status === "PUBLISHED";
  const authors = fields.authors;
  return (
    <SectionCard
      title={isPaper ? "作者（依署名順序）" : "參與者（選填，依顯示順序）"}
      description="可連結實驗室成員或填寫外部作者；用箭頭調整順序。"
    >
      {people.state !== "ready" && (
        <Notice tone="warning" className="mb-3">
          成員名單暫時無法讀取；目前不能新增成員關聯。
        </Notice>
      )}
      {authors.length === 0 && (
        <p className="mb-3 text-sm text-muted-foreground">尚未加入參與者。</p>
      )}
      <ol className="grid gap-2" aria-label={isPaper ? "作者" : "參與者"}>
        {authors.map((author, index) => (
          <li
            key={index}
            className="grid grid-cols-[1.75rem_minmax(0,1fr)] items-start gap-2 rounded-lg border border-border bg-background/60 p-2.5 sm:grid-cols-[1.75rem_9.5rem_minmax(0,1fr)_auto] sm:items-center"
          >
            <span className="grid h-9 place-items-center font-mono text-xs text-muted-foreground pointer-coarse:h-11">
              {index + 1}
            </span>
            <Select
              value={author.memberId ? "member" : "external"}
              onValueChange={(value) =>
                actions.updateAuthor(
                  index,
                  value === "member"
                    ? { memberId: members[0]?.id ?? null, externalName: null }
                    : { memberId: null, externalName: "" },
                )
              }
              disabled={locked || (members.length === 0 && !author.memberId)}
            >
              <SelectTrigger aria-label={`第 ${index + 1} 位作者來源`} className="w-full bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="external">外部作者</SelectItem>
                {(members.length > 0 || author.memberId) && (
                  <SelectItem value="member">實驗室成員</SelectItem>
                )}
              </SelectContent>
            </Select>
            <div className="col-start-2 sm:col-start-auto">
              {author.memberId ? (
                <Select
                  value={author.memberId}
                  onValueChange={(value) =>
                    actions.updateAuthor(index, { memberId: value, externalName: null })
                  }
                  disabled={locked}
                >
                  <SelectTrigger
                    aria-label={`第 ${index + 1} 位作者成員`}
                    className="w-full bg-card"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {!members.some((member) => member.id === author.memberId) && (
                      <SelectItem value={author.memberId}>
                        {item?.authors[index]?.displayName ?? "原成員"}
                      </SelectItem>
                    )}
                    {members.map((member) => (
                      <SelectItem key={member.id} value={member.id}>
                        {member.displayName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  aria-label={`第 ${index + 1} 位作者姓名`}
                  placeholder="作者姓名"
                  value={author.externalName ?? ""}
                  onChange={(event) =>
                    actions.updateAuthor(index, {
                      memberId: null,
                      externalName: event.target.value,
                    })
                  }
                  required
                  maxLength={180}
                  disabled={locked}
                  className="bg-card"
                />
              )}
            </div>
            <div className="col-start-2 flex justify-end gap-0.5 sm:col-start-auto">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`將第 ${index + 1} 位作者上移`}
                disabled={locked || index === 0}
                onClick={() => actions.moveAuthor(index, -1)}
              >
                <ArrowUp />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`將第 ${index + 1} 位作者下移`}
                disabled={locked || index === authors.length - 1}
                onClick={() => actions.moveAuthor(index, 1)}
              >
                <ArrowDown />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`移除第 ${index + 1} 位作者`}
                className="text-muted-foreground hover:text-destructive"
                disabled={locked || (isPaper && authors.length === 1)}
                onClick={() =>
                  fields.setAuthors((previous) =>
                    previous.filter((_, position) => position !== index),
                  )
                }
              >
                <X />
              </Button>
            </div>
          </li>
        ))}
      </ol>
      {item?.status !== "PUBLISHED" && (
        <Button
          type="button"
          variant="outline"
          className="mt-3 w-full border-dashed"
          disabled={busy || authors.length >= 100}
          onClick={() =>
            fields.setAuthors((previous) => [...previous, { memberId: null, externalName: "" }])
          }
        >
          <Plus />
          {isPaper ? "新增作者" : "新增參與者"}
        </Button>
      )}
    </SectionCard>
  );
}

function PreviewDialog({ admin, open }: { admin: PublicationAdmin; open: boolean }) {
  const { fields, memberNames, preview } = admin;
  return (
    <Dialog open={open} onOpenChange={(next) => !next && preview.close()}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 p-0 sm:max-w-3xl">
        <DialogHeader className="border-b border-border px-6 py-4 text-left">
          <DialogTitle className="flex items-center gap-2 text-sm font-medium">
            <Eye className="size-4 text-muted-foreground" />
            成果預覽
            <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs text-warning">
              不代表已發布
            </span>
          </DialogTitle>
          <DialogDescription className="sr-only">
            以公開頁面的排版檢視目前的成果內容。
          </DialogDescription>
        </DialogHeader>
        <article className="overflow-y-auto px-6 py-8 sm:px-10">
          <p className="text-xs text-muted-foreground">
            {typeLabels[fields.type]} · {fields.year}
            {fields.venue ? ` · ${fields.venue}` : ""}
          </p>
          <h2 className="mt-2 text-2xl leading-snug font-semibold tracking-tight text-pretty">
            {fields.title || "未命名發表物"}
          </h2>
          <p className="mt-2 text-sm">
            {fields.authors
              .map((author) =>
                author.memberId
                  ? (memberNames.get(author.memberId) ?? "成員")
                  : author.externalName || "未填作者",
              )
              .join(", ")}
          </p>
          <div className="mt-4 grid gap-1 text-sm text-muted-foreground">
            {fields.doi && <div>DOI：{fields.doi}</div>}
            {fields.progress && <div>進度：{fields.progress}</div>}
            {fields.projectUrl && <div>網址：{fields.projectUrl}</div>}
          </div>
          {fields.summary && <p className="mt-4 text-pretty">{fields.summary}</p>}
          <div className="rich-text mt-6" dangerouslySetInnerHTML={{ __html: preview.html }} />
        </article>
      </DialogContent>
    </Dialog>
  );
}
