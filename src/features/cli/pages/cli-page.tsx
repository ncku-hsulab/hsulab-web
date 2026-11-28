import { ArrowUpRight, Copy } from "lucide-react";
import { useState, type ReactNode } from "react";
import { CopyButton } from "@/components/copy-button";
import { portalUrl } from "@/features/auth/lib/portal-link";
import { Page, PageHeader } from "@/features/workspace/components/page-layout";
import { Segmented } from "@/features/workspace/components/segmented";
import { cn } from "@/lib/utils";
import { TerminalHero } from "@/features/cli/components/terminal-hero";
import { AgentPromptBlock } from "@/features/cli/components/agent-prompt-block";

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

/** A part of the reference: calmer than the three steps above it. */
function Section({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section
      id={id}
      className="grid min-w-0 scroll-mt-20 gap-4 py-7"
      aria-labelledby={`cli-${title}`}
    >
      <h3 id={`cli-${title}`} className="text-[15px] font-semibold">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** One of the three numbered steps: rule, numeral, title, one line, then the command. */
function Step({ number, title, children }: { number: string; title: string; children: ReactNode }) {
  return (
    <li className="grid min-w-0 content-start gap-3 border-t border-border pt-4">
      <span
        aria-hidden
        className="font-mono text-[34px] leading-none font-light text-muted-foreground/70 tabular-nums"
      >
        {number}
      </span>
      <h3 className="text-[16px] font-semibold">{title}</h3>
      {children}
    </li>
  );
}

function Lede({ children }: { children: ReactNode }) {
  return (
    <p className="text-[13.5px] leading-relaxed text-pretty text-muted-foreground">{children}</p>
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
export function CliPage({ name }: { name?: string }) {
  const [platform, setPlatform] = useState<Platform>("unix");
  const chosen = install[platform];
  return (
    <Page className="max-w-5xl">
      <PageHeader
        title="命令列工具"
        description="用 hsulab 在終端機撰寫、檢查與發布網站內容，也能交給 AI agent 代勞；權限與網站管理相同。"
      />

      <TerminalHero name={name || "你的帳號"} />

      <section aria-labelledby="cli-start" className="mt-12">
        <h2 id="cli-start" className="sr-only">
          開始使用
        </h2>
        <ol className="grid gap-10 xl:grid-cols-[1.35fr_1fr_1fr] xl:gap-8">
          <Step number="01" title="安裝">
            <Lede>一行指令安裝，會先核對校驗碼與簽章；之後用 hsulab update 更新。</Lede>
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
          </Step>
          <Step number="02" title="登入">
            <Lede>在瀏覽器到單一入口核准這台電腦。</Lede>
            <Command command="hsulab auth login" />
            <Lede>
              沒有瀏覽器的機器加上 <Code>--device</Code>，再到
              <ExternalLink href={`${portal}/device`}>單一入口</ExternalLink>輸入代碼。
            </Lede>
          </Step>
          <Step number="03" title="開始">
            <Lede>把 Markdown 檔建立成網站草稿。</Lede>
            <Command command="hsulab site content create --file post.md" />
            <Lede>
              <a
                href="#cli-content"
                className="font-medium text-primary underline decoration-primary/30 underline-offset-4 hover:decoration-primary"
              >
                內容檔怎麼寫
              </a>
              ，以及更新、發布的流程見下方參考。
            </Lede>
          </Step>
        </ol>
      </section>

      <section aria-labelledby="cli-agent" className="mt-16 grid gap-4 lg:mt-20">
        <div>
          <h2 id="cli-agent" className="text-xl font-semibold tracking-tight">
            交給 AI agent
          </h2>
          <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed text-pretty text-muted-foreground">
            把這段提示詞貼給 Claude Code 等 agent，再寫下你的任務。它會自行安裝
            hsulab、讀內附的使用指南，並請你自己登入，不會經手密碼或驗證碼。
          </p>
        </div>
        <AgentPromptBlock />
        <p className="text-[13.5px] text-pretty text-muted-foreground">
          Claude Code 使用者可執行 <Code>hsulab agent skill install</Code>，之後不用再貼提示詞。
        </p>
      </section>

      <section aria-labelledby="cli-reference" className="mt-16 lg:mt-20">
        <h2
          id="cli-reference"
          className="border-b border-border pb-3 text-xl font-semibold tracking-tight"
        >
          參考
        </h2>
        <div className="max-w-3xl divide-y divide-border">
          <Section id="cli-content" title="撰寫文章與頁面">
            <p className="px-1 text-[13.5px] leading-relaxed text-pretty text-muted-foreground">
              一篇內容是一個檔案：開頭的 YAML 寫標題、網址與作者等設定，下面是 Markdown 內文。成員
              ID 可用 <Code>hsulab site taxonomy options</Code> 查詢，實驗室以外的作者寫{" "}
              <Code>externalName</Code>。
            </p>
            <FileExample name="post.md" content={postFile} />
            <Steps steps={contentSteps} />
          </Section>

          <Section title="研究成果">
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
              <li>
                安裝位置是 <Code>{install.unix.where}</Code>（Windows：
                <Code>{install.windows.where}</Code>）；SSH 連線時 <Code>auth login</Code>{" "}
                會自動改用代碼登入。登入過的電腦可在單一入口的
                <ExternalLink href={`${portal}/cli`}>命令列工具</ExternalLink>頁面查看與撤銷。
              </li>
            </ul>
          </Section>
        </div>
      </section>

      <footer className="mt-10 border-t border-border pt-5 text-[13.5px] text-muted-foreground">
        說明文件：<ExternalLink href={contentGuide}>內容檔格式</ExternalLink>、
        <ExternalLink href={commandReference}>指令參考</ExternalLink>、
        <ExternalLink href={repo}>GitHub</ExternalLink>
      </footer>
    </Page>
  );
}
