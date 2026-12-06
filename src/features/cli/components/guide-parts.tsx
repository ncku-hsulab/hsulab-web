import { ArrowUpRight, Copy } from "lucide-react";
import type { ReactNode } from "react";
import { CopyButton } from "@/components/copy-button";

export type Row = { command: string; note: ReactNode };

/** One command on a quiet fill, copied in one tap; long ones wrap instead of scrolling. */
export function Command({ command }: { command: string }) {
  return (
    <div className="flex min-w-0 items-start gap-2 rounded-xl bg-muted py-1 pr-1 pl-4">
      <code className="min-w-0 flex-1 py-2 font-mono text-[13px] leading-6 break-all whitespace-pre-wrap">
        <span aria-hidden className="mr-[1ch] text-muted-foreground select-none">
          $
        </span>
        {command}
      </code>
      <CopyButton
        text={() => command}
        label={`複製指令：${command}`}
        className="grid size-10 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        <Copy className="size-4" aria-hidden />
      </CopyButton>
    </div>
  );
}

/** A whole example file on the dark surface; it wraps so the page never scrolls sideways. */
export function FileExample({ name, content }: { name: string; content: string }) {
  return (
    <figure className="surface-inverse m-0 min-w-0 overflow-hidden rounded-[20px] max-sm:-mx-4 max-sm:rounded-none">
      <figcaption className="flex h-11 items-center justify-between gap-2 pr-2 pl-4 sm:pl-5">
        <span className="font-mono text-[12.5px] text-muted-foreground">{name}</span>
        <CopyButton
          text={() => content}
          label={`複製 ${name}`}
          preview={name}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-current"
        >
          <Copy className="size-3.5" aria-hidden />
          複製
        </CopyButton>
      </figcaption>
      <pre className="m-0 px-4 pb-5 font-mono sm:px-5 text-[12.5px] leading-6 break-words whitespace-pre-wrap text-foreground">
        <code>{content}</code>
      </pre>
    </figure>
  );
}

/** Uniform rows split by hairlines: a line of text, then its command. */
export function Rows({ rows }: { rows: Row[] }) {
  return (
    <ol className="divide-y divide-border">
      {rows.map((row) => (
        <li key={row.command} className="grid min-w-0 gap-2.5 py-5 first:pt-0 last:pb-0">
          <p className="text-[14px] leading-relaxed text-pretty text-muted-foreground">
            {row.note}
          </p>
          <Command command={row.command} />
        </li>
      ))}
    </ol>
  );
}

export function TextRows({ items }: { items: ReactNode[] }) {
  return (
    <ul className="divide-y divide-border">
      {items.map((item, index) => (
        <li
          key={index}
          className="py-4 text-[14px] leading-relaxed text-pretty first:pt-0 last:pb-0"
        >
          {item}
        </li>
      ))}
    </ul>
  );
}

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-0.5 font-medium text-primary underline decoration-primary/30 underline-offset-4 transition-colors hover:decoration-primary"
    >
      {children}
      <ArrowUpRight className="size-3.5" aria-hidden />
      <span className="sr-only">（新分頁）</span>
    </a>
  );
}

export function Code({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.9em] [overflow-wrap:anywhere]">
      {children}
    </code>
  );
}

export const postFile = `---
kind: blog           # blog、news 或 page
slug: my-first-post  # 小寫英文與連字號
title: 文章標題
locale: zh           # zh 或 en
summary: 一句話摘要。
tags: [lab-life]
authors:
  - memberId: <成員 ID>
  - externalName: Jane Doe
---
內文用 **Markdown**，可以有[連結](/zh)
與待辦清單：

- [x] 完成初稿
- [ ] 請老師確認`;

export const paperFile = `---
type: CONFERENCE_PAPER
title: 論文標題
venue: 期刊或會議名稱
year: 2025
authors:
  - memberId: <成員 ID>
  - externalName: Jane Doe
---
這段內文會成為成果頁的說明。`;

export const contentSteps: Row[] = [
  {
    command: "hsulab site validate post.md --remote",
    note: "先在本機檢查格式，再請網站確認內容不會被改動。",
  },
  { command: "hsulab site content create --file post.md", note: "建立草稿，畫面會顯示它的 ID。" },
  {
    command: "hsulab site content publish blog <id>",
    note: (
      <>
        發布；建立時加上 <Code>--publish</Code> 也可以。
      </>
    ),
  },
  {
    command: "hsulab site content get blog <id> --export post.html",
    note: "把網站上的版本匯出成內容檔，含 ID 與版本。",
  },
  {
    command: "hsulab site content update --file post.html",
    note: "依檔案裡的 ID 更新；若網站上已有人改過會拒絕，請重新匯出再改。",
  },
];

export const publicationSteps: Row[] = [
  {
    command: "hsulab site publication list",
    note: (
      <>
        列出成果；加 <Code>--mine</Code> 只看自己是作者的。
      </>
    ),
  },
  { command: "hsulab site publication create --file paper.md", note: "以檔案建立成果草稿。" },
  {
    command: "hsulab site publication doi <doi>",
    note: (
      <>
        向 Crossref 查詢 DOI 的書目資料；只知道標題時用 <Code>--title</Code>。
      </>
    ),
  },
];
