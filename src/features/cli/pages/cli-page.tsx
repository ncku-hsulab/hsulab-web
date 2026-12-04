import { Link } from "@tanstack/react-router";
import {
  ArrowDown,
  ArrowUpRight,
  Bot,
  Check,
  ChevronRight,
  Copy,
  FileText,
  SquareTerminal,
} from "lucide-react";
import { Code, Command, ExternalLink } from "@/features/cli/components/guide-parts";
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { CopyButton } from "@/components/copy-button";
import { portalUrl } from "@/features/auth/lib/portal-link";
import { Page } from "@/features/workspace/components/page-layout";
import { cn } from "@/lib/utils";
import { AgentPromptBlock } from "@/features/cli/components/agent-prompt-block";
import { CapabilityGrid } from "@/features/cli/components/capability-grid";
import { StepTerminal, TerminalSnippet } from "@/features/cli/components/step-terminal";
import { useActiveStep } from "@/features/cli/hooks/use-active-step";
import { agentPrompt } from "@/features/cli/lib/agent-prompt";
import { install, sessionFor, type Platform } from "@/features/cli/lib/session";

const repo = "https://github.com/ncku-hsulab/hsulab-cli";
/** 完整說明: every command, its flags and formats (agents and the curious read it there). */
const commandReference = `${repo}/blob/main/docs/commands/hsulab.md`;
/** The CLI's own default Portal, for builds without a configured one. */
const portal = portalUrl ?? "https://portal.hsulab.net";

/** The two columns shared by the steps, the agent section and the reference. */
const columns = "2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] 2xl:gap-x-24";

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
/** A row to a second-level page or an outside document. */
function MoreRow({
  title,
  note,
  to,
  href,
}: {
  title: string;
  note: string;
  to?: "/workspace/cli/content" | "/workspace/cli/publications";
  href?: string;
}) {
  const row =
    "group flex min-h-16 w-full items-center gap-4 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none sm:px-2";
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">{title}</span>
        <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">{note}</span>
      </span>
      {to ? (
        <ChevronRight
          className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
          aria-hidden
        />
      ) : (
        <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      )}
    </>
  );
  return (
    <li>
      {to ? (
        <Link to={to} className={row}>
          {body}
        </Link>
      ) : (
        <a href={href} target="_blank" rel="noopener noreferrer" className={row}>
          {body}
          <span className="sr-only">（新分頁）</span>
        </a>
      )}
    </li>
  );
}

export function CliPage({ name }: { name?: string }) {
  const [chosenPlatform, setPlatform] = useState<Platform | null>(null);
  // The visitor's system once hydrated; the server renders macOS／Linux.
  const detected = useSyncExternalStore(
    noSubscribe,
    () => (/Windows/.test(navigator.userAgent) ? "windows" : "unix"),
    () => "unix" as const,
  );
  const platform = chosenPlatform ?? detected;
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
          在終端機寫文章、管理成果與個人頁，也能交給 AI agent。
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
          <CopyPill text={chosen.command} label="複製安裝指令" />
          <p className="font-mono text-[12.5px] text-muted-foreground">
            hsulab 最新版 · {chosen.label}
          </p>
        </div>
      </header>

      <CapabilityGrid
        portal={portal}
        reference={commandReference}
        onAgent={() => scrollToId("cli-agent")}
      />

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
            >
              <TerminalSnippet
                lines={session[0]!}
                copy={chosen.command}
                tabs={(Object.keys(install) as Platform[]).map((value) => ({
                  value,
                  label: install[value].label,
                }))}
                tab={platform}
                onTab={(value) => setPlatform(value as Platform)}
              />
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
                  <Link
                    to="/workspace/cli/content"
                    className="font-medium text-primary underline decoration-primary/30 underline-offset-4 hover:decoration-primary"
                  >
                    內容檔格式
                  </Link>
                  另有一頁。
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
            或執行 <Code>hsulab agent skill install</Code>，之後不用再貼。
          </p>
        </div>
        <AgentPromptBlock />
      </section>

      <nav aria-labelledby="cli-more" className="mt-28 lg:mt-36">
        <h2
          id="cli-more"
          className="mb-3 text-[13px] font-medium tracking-wide text-muted-foreground"
        >
          更多
        </h2>
        <ul className="divide-y divide-border border-y border-border">
          <MoreRow
            title="撰寫文章與頁面"
            note="內容檔怎麼寫、建立、發布與更新"
            to="/workspace/cli/content"
          />
          <MoreRow
            title="研究成果"
            note="以檔案新增成果、查詢 DOI"
            to="/workspace/cli/publications"
          />
          <MoreRow
            title="裝置"
            note="在單一入口輸入代碼、登出用過的電腦"
            href={`${portal}/cli/devices`}
          />
          <MoreRow title="完整說明" note="每個指令的選項與格式（GitHub）" href={commandReference} />
        </ul>
      </nav>
    </Page>
  );
}
