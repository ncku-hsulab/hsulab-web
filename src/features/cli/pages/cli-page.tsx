import { ArrowDown, ArrowUpRight, Bot, Check, Copy, FileText, SquareTerminal } from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { CopyButton } from "@/components/copy-button";
import { portalUrl } from "@/features/auth/lib/portal-link";
import { Page } from "@/features/workspace/components/page-layout";
import { Segmented } from "@/features/workspace/components/segmented";
import { cn } from "@/lib/utils";
import { AgentPromptBlock } from "@/features/cli/components/agent-prompt-block";
import { StepTerminal, TerminalSnippet } from "@/features/cli/components/step-terminal";
import { useActiveStep } from "@/features/cli/hooks/use-active-step";
import { agentPrompt } from "@/features/cli/lib/agent-prompt";
import { cliVersion, install, sessionFor, type Platform } from "@/features/cli/lib/session";

const repo = "https://github.com/ncku-hsulab/hsulab-cli";
const contentGuide = `${repo}/blob/main/docs/CONTENT.md`;
const commandReference = `${repo}/blob/main/docs/commands/hsulab.md`;
/** The CLI's own default Portal, for builds without a configured one. */
const portal = portalUrl ?? "https://portal.hsulab.net";

/** The two columns shared by the steps, the agent section and the reference. */
const columns = "2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] 2xl:gap-x-24";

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

type Row = { command: string; note: ReactNode };

const contentSteps: Row[] = [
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

const publicationSteps: Row[] = [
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

type Topic = "content" | "publication" | "rules";
const topics: { value: Topic; label: string }[] = [
  { value: "content", label: "文章與頁面" },
  { value: "publication", label: "研究成果" },
  { value: "rules", label: "規則" },
];

const stepLabels = ["01 安裝", "02 登入", "03 開始", "04 交給 AI agent"];

const noSubscribe = () => () => {};

function scrollToId(id: string) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById(id)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
}

/** A pill button whose label flips to 已複製 for a moment after copying. */
function CopyPill({
  text,
  label,
  preview,
  tone = "primary",
}: {
  text: string;
  label: string;
  preview?: string;
  tone?: "primary" | "quiet";
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2400);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <CopyButton
      text={() => text}
      label={label}
      preview={preview}
      onCopied={() => setCopied(true)}
      className={cn(
        "inline-flex h-11 items-center gap-2 rounded-full px-6 text-[14px] font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none",
        tone === "primary"
          ? "bg-primary text-primary-foreground hover:bg-primary/90"
          : "bg-muted text-foreground hover:bg-muted/70",
      )}
    >
      {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      <span aria-live="polite">{copied ? "已複製" : label}</span>
    </CopyButton>
  );
}

/** One command on a quiet fill, copied in one tap; long ones wrap instead of scrolling. */
function Command({ command }: { command: string }) {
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
        className="grid size-10 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <Copy className="size-4" aria-hidden />
      </CopyButton>
    </div>
  );
}

/** A whole example file on the dark surface; it wraps so the page never scrolls sideways. */
function FileExample({ name, content }: { name: string; content: string }) {
  return (
    <figure className="surface-inverse m-0 min-w-0 overflow-hidden rounded-[20px] max-sm:-mx-4 max-sm:rounded-none">
      <figcaption className="flex h-11 items-center justify-between gap-2 pr-2 pl-4 sm:pl-5">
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
      <pre className="m-0 px-4 pb-5 font-mono sm:px-5 text-[12.5px] leading-6 break-words whitespace-pre-wrap text-foreground">
        <code>{content}</code>
      </pre>
    </figure>
  );
}

/** Uniform rows split by hairlines: a line of text, then its command. */
function Rows({ rows }: { rows: Row[] }) {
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

function TextRows({ items }: { items: ReactNode[] }) {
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

function JumpLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a
      href={`#${to}`}
      onClick={(event) => {
        event.preventDefault();
        scrollToId(to);
      }}
      className="font-medium text-primary underline decoration-primary/30 underline-offset-4 transition-colors hover:decoration-primary"
    >
      {children}
    </a>
  );
}

function Code({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.9em] [overflow-wrap:anywhere]">
      {children}
    </code>
  );
}

function SectionHeading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="text-[26px] leading-tight font-semibold tracking-tight lg:text-[32px]">
      {children}
    </h2>
  );
}

/** One step: numeral and marker, title, a line or two, its command, then one extra line. */
function Step({
  index,
  active,
  title,
  lede,
  lead,
  command,
  extra,
  register,
  children,
}: {
  index: number;
  active: number;
  title: string;
  lede: ReactNode;
  /** Shown before the command, e.g. the platform switch. */
  lead?: ReactNode;
  command: string;
  extra?: ReactNode;
  register: (node: HTMLElement | null) => void;
  children: ReactNode;
}) {
  const on = active === index;
  return (
    <li
      ref={register}
      aria-labelledby={`cli-step-${index}`}
      className={cn(
        "min-w-0 transition-opacity duration-500 2xl:flex 2xl:min-h-[68vh] 2xl:items-center",
        active >= 0 && !on && "2xl:opacity-35 2xl:focus-within:opacity-100 2xl:hover:opacity-100",
      )}
    >
      <div className="w-full 2xl:max-w-[30rem]">
        <div className="flex items-center gap-3 font-mono text-[13px] text-muted-foreground tabular-nums">
          <span>{String(index + 1).padStart(2, "0")}</span>
          <span
            aria-hidden
            className={cn(
              "h-0.5 w-8 rounded-full bg-border transition-all duration-500",
              on && "2xl:w-14 2xl:bg-marker",
            )}
          />
        </div>
        <h3
          id={`cli-step-${index}`}
          className="mt-4 text-[24px] leading-tight font-semibold tracking-tight lg:text-[28px]"
        >
          {title}
        </h3>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-pretty text-muted-foreground">
          {lede}
        </p>
        {lead && <div className="mt-5">{lead}</div>}
        <div className="mt-6 2xl:hidden">{children}</div>
        <div className="mt-6 hidden 2xl:block">
          <Command command={command} />
        </div>
        <div className="mt-4 max-w-xl text-[13.5px] leading-relaxed text-pretty text-muted-foreground">
          {extra}
        </div>
      </div>
    </li>
  );
}

/** How website editors install the hsulab CLI, sign in and write content from files. */
export function CliPage({ name }: { name?: string }) {
  const [chosenPlatform, setPlatform] = useState<Platform | null>(null);
  // The visitor's system once hydrated; the server renders macOS／Linux.
  const detected = useSyncExternalStore(
    noSubscribe,
    () => (/Windows/.test(navigator.userAgent) ? "windows" : "unix"),
    () => "unix" as const,
  );
  const platform = chosenPlatform ?? detected;
  const [topic, setTopic] = useState<Topic>("content");
  const { active, register } = useActiveStep(4);
  const session = useMemo(() => sessionFor(name || "你的帳號", platform), [name, platform]);

  const chosen = install[platform];

  return (
    <Page className="max-w-6xl overflow-x-clip">
      <header className="pt-4 pb-20 lg:pt-12 lg:pb-28">
        <button
          type="button"
          onClick={() => scrollToId("cli-agent")}
          className="inline-flex h-9 max-w-full items-center gap-2.5 rounded-full border border-border bg-background pr-4 pl-1.5 text-[13px] font-medium transition-colors hover:border-foreground/25 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span aria-hidden className="flex -space-x-1.5">
            {[Bot, SquareTerminal, FileText].map((Icon, index) => (
              <span
                key={index}
                className="grid size-6 place-items-center rounded-full bg-primary text-primary-foreground ring-2 ring-background"
              >
                <Icon className="size-3" />
              </span>
            ))}
          </span>
          <span className="truncate">讓你的 AI agent 加入 HsuLab</span>
          <ArrowDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        </button>
        <h1 className="mt-8 text-[38px] leading-[1.08] font-semibold tracking-[-0.02em] text-balance sm:text-[48px] lg:text-[60px]">
          hsulab-cli
        </h1>
        <p className="mt-5 max-w-xl text-[16px] leading-relaxed text-pretty text-muted-foreground lg:text-[17px]">
          在終端機寫文章、管理成果，也能交給 AI agent。
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
          <CopyPill text={chosen.command} label="複製安裝指令" />
          <p className="font-mono text-[12.5px] text-muted-foreground">
            hsulab {cliVersion} · {chosen.label}
          </p>
        </div>
      </header>

      <section aria-labelledby="cli-start">
        <h2 id="cli-start" className="sr-only">
          開始使用
        </h2>
        <div className={cn("grid", columns)}>
          <ol className="grid gap-20 2xl:gap-0">
            <Step
              index={0}
              active={active}
              register={register(0)}
              title="安裝"
              lede={
                <>
                  一行安裝，之後用 <Code>hsulab update</Code> 更新。
                </>
              }
              command={chosen.command}
              lead={
                <Segmented
                  label="作業系統"
                  value={platform}
                  onChange={setPlatform}
                  options={(Object.keys(install) as Platform[]).map((value) => ({
                    value,
                    label: install[value].label,
                  }))}
                />
              }
            >
              <TerminalSnippet lines={session[0]!} copy={chosen.command} />
            </Step>
            <Step
              index={1}
              active={active}
              register={register(1)}
              title="登入"
              lede="在瀏覽器核准這台電腦。"
              command="hsulab auth login"
              extra={
                <>
                  沒有瀏覽器時加上 <Code>--device</Code>，到
                  <ExternalLink href={`${portal}/device`}>單一入口</ExternalLink>輸入代碼。
                </>
              }
            >
              <TerminalSnippet lines={session[1]!} copy="hsulab auth login" />
            </Step>
            <Step
              index={2}
              active={active}
              register={register(2)}
              title="開始"
              lede="用 Markdown 建立草稿。"
              command="hsulab site content create --file post.md"
              extra={
                <>
                  <JumpLink to="cli-reference">內容檔格式</JumpLink>見下方。
                </>
              }
            >
              <TerminalSnippet
                lines={session[2]!}
                copy="hsulab site content create --file post.md"
              />
            </Step>
            <Step
              index={3}
              active={active}
              register={register(3)}
              title="交給 AI agent"
              lede="貼上提示詞，寫下任務。"
              command="hsulab agent guide"
              extra={<JumpLink to="cli-agent">看提示詞</JumpLink>}
            >
              <TerminalSnippet lines={session[3]!} copy="hsulab agent guide" />
            </Step>
          </ol>
          <div className="hidden pt-[max(0px,calc(34vh-14.5rem))] 2xl:block">
            <div className="sticky top-[max(6rem,calc(50vh-14.5rem))]">
              <StepTerminal
                steps={session}
                active={active}
                labels={stepLabels}
                summary="終端機示範：安裝、登入、建立草稿，最後由 agent 讀取使用指南。"
              />
            </div>
          </div>
        </div>
      </section>

      <section
        id="cli-agent"
        aria-labelledby="cli-agent-title"
        className={cn("grid scroll-mt-24 gap-12 pt-28 2xl:items-center lg:pt-36", columns)}
      >
        <div className="max-w-xl">
          <SectionHeading id="cli-agent-title">交給 AI agent</SectionHeading>
          <p className="mt-3 text-[15px] leading-relaxed text-pretty text-muted-foreground">
            貼給 agent，在最後寫下任務。發布或刪除前，它會先問你。
          </p>
          <div className="mt-8">
            <CopyPill
              text={agentPrompt}
              label="複製提示詞"
              preview="貼到 agent 後，在 My task: 後面寫下你的任務。"
            />
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-2">
            <span className="mr-1 text-[13px] text-muted-foreground">適用於</span>
            {["Claude Code", "Codex", "Cursor"].map((agent) => (
              <span
                key={agent}
                className="inline-flex h-7 items-center rounded-full bg-muted px-3 text-[12.5px] font-medium"
              >
                {agent}
              </span>
            ))}
          </div>
          <p className="mt-4 text-[13.5px] leading-relaxed text-pretty text-muted-foreground">
            或執行 <Code>hsulab agent skill install</Code>，之後不用再貼（Codex 加上{" "}
            <Code>--target codex</Code>）。
          </p>
        </div>
        <AgentPromptBlock />
      </section>

      <section
        id="cli-reference"
        aria-labelledby="cli-reference-title"
        className="scroll-mt-24 pt-28 lg:pt-36"
      >
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <SectionHeading id="cli-reference-title">參考</SectionHeading>
          <Segmented label="參考主題" value={topic} onChange={setTopic} options={topics} />
        </div>
        <div className={cn("mt-10 grid gap-10", columns)}>
          {topic === "content" && (
            <>
              <div className="min-w-0">
                <p className="mb-6 text-[15px] leading-relaxed text-pretty text-muted-foreground">
                  一篇內容是一個檔案：開頭的 YAML 寫標題、網址與作者，下面是 Markdown 內文。成員 ID
                  用 <Code>hsulab site taxonomy options</Code> 查詢，實驗室以外的作者寫{" "}
                  <Code>externalName</Code>。
                </p>
                <Rows rows={contentSteps} />
              </div>
              <div className="min-w-0 2xl:sticky 2xl:top-24 2xl:self-start">
                <FileExample name="post.md" content={postFile} />
              </div>
            </>
          )}
          {topic === "publication" && (
            <>
              <div className="min-w-0">
                <p className="mb-6 text-[15px] leading-relaxed text-pretty text-muted-foreground">
                  格式相同，欄位換成成果的類型、出處與年份；<Code>type</Code> 可填{" "}
                  <Code>JOURNAL_ARTICLE</Code>、<Code>CONFERENCE_PAPER</Code>、<Code>RESEARCH</Code>
                  、<Code>RESEARCH_UPDATE</Code> 或 <Code>PROJECT</Code>。
                </p>
                <Rows rows={publicationSteps} />
              </div>
              <div className="min-w-0 2xl:sticky 2xl:top-24 2xl:self-start">
                <FileExample name="paper.md" content={paperFile} />
              </div>
            </>
          )}
          {topic === "rules" && (
            <>
              <div className="min-w-0">
                <h3 className="mb-5 text-[13px] font-medium text-muted-foreground">內容與權限</h3>
                <TextRows
                  items={[
                    "成員只能寫自己的部落格文章；編輯與管理員可管理所有內容。",
                    "目前還不能放圖片。",
                    <>
                      網站需要刪改才能接受的內容會整筆拒絕並列出問題，不會默默刪掉；送出前可先跑{" "}
                      <Code>validate --remote</Code>。
                    </>,
                    <>
                      新內容預設是草稿；加上 <Code>--publish</Code> 或另外執行 <Code>publish</Code>{" "}
                      才會公開。
                    </>,
                  ]}
                />
              </div>
              <div className="min-w-0">
                <h3 className="mb-5 text-[13px] font-medium text-muted-foreground">這台電腦</h3>
                <TextRows
                  items={[
                    <>
                      安裝位置是 <Code>{install.unix.where}</Code>，Windows 是{" "}
                      <Code>{install.windows.where}</Code>。
                    </>,
                    <>
                      SSH 連線時 <Code>auth login</Code> 會自動改用代碼登入。
                    </>,
                    <>
                      登入過的電腦可在單一入口的
                      <ExternalLink href={`${portal}/cli`}>hsulab-cli</ExternalLink>
                      頁面查看與撤銷。
                    </>,
                  ]}
                />
              </div>
            </>
          )}
        </div>
      </section>

      <footer className="mt-28 flex flex-wrap gap-x-6 gap-y-2 border-t border-border pt-6 text-[13.5px] text-muted-foreground lg:mt-36">
        <ExternalLink href={contentGuide}>內容檔格式</ExternalLink>
        <ExternalLink href={commandReference}>指令參考</ExternalLink>
        <ExternalLink href={repo}>GitHub</ExternalLink>
      </footer>
    </Page>
  );
}
