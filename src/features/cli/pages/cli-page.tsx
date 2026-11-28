import { ArrowUpRight, Copy } from "lucide-react";
import { useState, type ReactNode } from "react";
import { CopyButton } from "@/components/copy-button";
import { portalUrl } from "@/features/auth/lib/portal-link";
import { Page, PageHeader } from "@/features/workspace/components/page-layout";
import { Segmented } from "@/features/workspace/components/segmented";
import { cn } from "@/lib/utils";

const repo = "https://github.com/ncku-hsulab/hsulab-cli";
const contentGuide = `${repo}/blob/main/docs/CONTENT.md`;
const commandReference = `${repo}/blob/main/docs/commands/hsulab.md`;
/** The CLI's own default Portal, for builds without a configured one. */
const portal = portalUrl ?? "https://portal.hsulab.net";

const install = {
  unix: {
    label: "macOS／Linux",
    command:
      "curl -fsSL https://raw.githubusercontent.com/ncku-hsulab/hsulab-cli/main/install.sh | sh",
    where: "~/.local/bin",
  },
  windows: {
    label: "Windows",
    command: "irm https://raw.githubusercontent.com/ncku-hsulab/hsulab-cli/main/install.ps1 | iex",
    where: "%LOCALAPPDATA%\\Programs\\hsulab",
  },
} as const;
type Platform = keyof typeof install;

const postFile = `---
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

const paperFile = `---
type: CONFERENCE_PAPER
title: 論文標題
venue: 期刊或會議名稱
year: 2025
authors:
  - memberId: <成員 ID>
  - externalName: Jane Doe
---
這段內文會成為成果頁的說明。`;

const contentSteps: { command: string; note: ReactNode }[] = [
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

const publicationSteps: { command: string; note: ReactNode }[] = [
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

/** One command on the dark code surface, copied in one tap. */
function Command({ command, className }: { command: string; className?: string }) {
  return (
    <div
      className={cn(
        "surface-inverse flex min-w-0 items-start gap-2 rounded-xl py-1.5 pr-1.5 pl-3.5",
        className,
      )}
    >
      <code className="min-w-0 flex-1 py-1.5 font-mono text-[12.5px] leading-6 text-foreground [overflow-wrap:anywhere] sm:text-[13px]">
        <span aria-hidden className="text-muted-foreground select-none">
          ${" "}
        </span>
        {command}
      </code>
      <CopyButton
        text={() => command}
        label={`複製指令：${command}`}
        className="grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-foreground/40 focus-visible:outline-none"
      >
        <Copy className="size-4" aria-hidden />
      </CopyButton>
    </div>
  );
}

/** A whole example file; it scrolls inside itself so the page never does. */
function FileExample({ name, content }: { name: string; content: string }) {
  return (
    <figure className="surface-inverse m-0 min-w-0 overflow-hidden rounded-xl">
      <figcaption className="flex h-11 items-center justify-between gap-2 pr-1.5 pl-3.5">
        <span className="font-mono text-[12.5px] text-muted-foreground">{name}</span>
        <CopyButton
          text={() => content}
          label={`複製 ${name}`}
          preview={name}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-foreground/40 focus-visible:outline-none"
        >
          <Copy className="size-3.5" aria-hidden />
          複製
        </CopyButton>
      </figcaption>
      <pre className="overflow-x-auto overscroll-x-contain px-3.5 pb-3.5 font-mono text-[12.5px] leading-6 text-foreground">
        <code>{content}</code>
      </pre>
    </figure>
  );
}

function Steps({ steps }: { steps: { command: string; note: ReactNode }[] }) {
  return (
    <ol className="grid gap-4">
      {steps.map((step) => (
        <li key={step.command} className="grid min-w-0 gap-1.5">
          <p className="px-1 text-[13.5px] text-pretty text-muted-foreground">{step.note}</p>
          <Command command={step.command} />
        </li>
      ))}
    </ol>
  );
}

function Section({
  index,
  title,
  children,
}: {
  index?: number;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="grid min-w-0 gap-4 py-7 first:pt-2" aria-labelledby={`cli-${title}`}>
      <h2 id={`cli-${title}`} className="flex items-baseline gap-2.5 text-lg font-semibold">
        {index !== undefined && (
          <span className="font-mono text-[13px] font-medium text-muted-foreground tabular-nums">
            {String(index).padStart(2, "0")}
          </span>
        )}
        {title}
      </h2>
      {children}
    </section>
  );
}

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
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

function Code({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.9em] whitespace-nowrap">
      {children}
    </code>
  );
}

/** How website editors install the hsulab CLI, sign in and write content from files. */
export function CliPage() {
  const [platform, setPlatform] = useState<Platform>("unix");
  const chosen = install[platform];
  return (
    <Page width="narrow">
      <PageHeader
        title="命令列工具"
        description="用 hsulab 在自己的編輯器撰寫文章與成果，再從終端機檢查、建立與發布。權限與網站管理相同。"
      />

      <div className="divide-y divide-border">
        <Section index={1} title="安裝">
          <Segmented
            label="作業系統"
            value={platform}
            onChange={setPlatform}
            options={(Object.keys(install) as Platform[]).map((value) => ({
              value,
              label: install[value].label,
            }))}
          />
          <Command command={chosen.command} />
          <p className="px-1 text-[13.5px] leading-relaxed text-pretty text-muted-foreground">
            安裝到 <Code>{chosen.where}</Code>
            ，安裝前會比對發行檔的校驗碼；電腦上有 cosign 時也會驗證簽章。之後用{" "}
            <Code>hsulab update</Code> 更新，不會自動安裝新版。
          </p>
        </Section>

        <Section index={2} title="登入">
          <Command command="hsulab auth login" />
          <p className="px-1 text-[13.5px] leading-relaxed text-pretty text-muted-foreground">
            會開啟瀏覽器，到單一入口登入並核准這台電腦。
          </p>
          <Command command="hsulab auth login --device" />
          <p className="px-1 text-[13.5px] leading-relaxed text-pretty text-muted-foreground">
            在 SSH 或沒有瀏覽器的機器上改用這個指令（SSH
            連線時會自動使用）。畫面會顯示一組代碼，用手機或其他電腦到{" "}
            <ExternalLink
              href={`${portal}/device`}
            >{`${new URL(portal).host}/device`}</ExternalLink>{" "}
            輸入即可。
          </p>
          <p className="px-1 text-[13.5px] leading-relaxed text-pretty text-muted-foreground">
            登入過的電腦可在單一入口的
            <ExternalLink href={`${portal}/cli`}>命令列工具</ExternalLink>
            頁面查看與撤銷。
          </p>
        </Section>

        <Section index={3} title="撰寫文章與頁面">
          <p className="px-1 text-[13.5px] leading-relaxed text-pretty text-muted-foreground">
            一篇內容是一個檔案：開頭的 YAML 寫標題、網址與作者等設定，下面是 Markdown 內文。成員 ID
            可用 <Code>hsulab site taxonomy options</Code> 查詢，實驗室以外的作者寫{" "}
            <Code>externalName</Code>。
          </p>
          <FileExample name="post.md" content={postFile} />
          <Steps steps={contentSteps} />
        </Section>

        <Section index={4} title="研究成果">
          <p className="px-1 text-[13.5px] leading-relaxed text-pretty text-muted-foreground">
            格式相同，欄位換成成果的類型、出處與年份；<Code>type</Code> 可填{" "}
            <Code>JOURNAL_ARTICLE</Code>、<Code>CONFERENCE_PAPER</Code>、<Code>RESEARCH</Code>、
            <Code>RESEARCH_UPDATE</Code> 或 <Code>PROJECT</Code>。
          </p>
          <FileExample name="paper.md" content={paperFile} />
          <Steps steps={publicationSteps} />
        </Section>

        <Section title="規則">
          <ul className="grid list-disc gap-2 pl-5 text-[14px] leading-relaxed text-pretty marker:text-muted-foreground">
            <li>
              權限與網站管理相同：成員只能寫自己的部落格文章，並須列在作者中；編輯與管理員可管理所有內容。
            </li>
            <li>目前還不能上傳圖片；內文只能使用網站編輯器支援的格式。</li>
            <li>
              網站需要刪改才能接受的內容會整筆拒絕，並列出問題，不會默默刪掉；送出前可先跑{" "}
              <Code>validate --remote</Code>。
            </li>
            <li>
              新內容預設是草稿；加上 <Code>--publish</Code> 或另外執行 <Code>publish</Code>{" "}
              才會公開。
            </li>
          </ul>
          <p className="px-1 text-[13.5px] leading-relaxed text-pretty text-muted-foreground">
            完整說明見 <ExternalLink href={contentGuide}>內容檔格式</ExternalLink>、
            <ExternalLink href={commandReference}>指令參考</ExternalLink>與{" "}
            <ExternalLink href={repo}>GitHub</ExternalLink>。
          </p>
        </Section>
      </div>
    </Page>
  );
}
