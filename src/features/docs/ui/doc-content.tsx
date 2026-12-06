import { Link } from "@tanstack/react-router";
import { AlertTriangle, ArrowUpRight, Info } from "lucide-react";
import { Fragment, useState, type ComponentType, type ReactNode } from "react";
import { Command, FileExample } from "@/features/cli/components/guide-parts";
import { workspaceLinkProps } from "@/features/workspace/lib/nav";
import { cn } from "@/lib/utils";
import { DocLink } from "@/features/docs/doc-link";
import { parseDocHref } from "@/features/docs/links";
import type { Block, Inline } from "@/features/docs/model";

/** The components `::name` places; handed in, so the renderer knows no diagram. */
export type EmbedRegistry = Readonly<Record<string, ComponentType>>;

const link =
  "font-medium text-(--link) underline decoration-(--link)/40 underline-offset-[3px] hover:decoration-current";

function Text({ content }: { content: Inline[] }) {
  return content.map((part, index) => {
    switch (part.kind) {
      case "text":
        return <Fragment key={index}>{part.text}</Fragment>;
      case "strong":
        return (
          <strong key={index} className="font-semibold">
            <Text content={part.children} />
          </strong>
        );
      case "code":
        return (
          <code
            key={index}
            className="rounded-[5px] bg-muted px-[0.36em] py-[0.12em] font-mono text-[0.88em] [overflow-wrap:anywhere]"
          >
            {part.text}
          </code>
        );
      case "link":
        return <TextLink key={index} href={part.href} content={part.children} />;
    }
  });
}

function TextLink({ href, content }: { href: string; content: Inline[] }) {
  const target = parseDocHref(href);
  const children = <Text content={content} />;
  if (target) return <DocLink {...target}>{children}</DocLink>;
  if (href.startsWith("/"))
    return (
      <Link {...workspaceLinkProps(href)} className={link}>
        {children}
      </Link>
    );
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={link}>
      {children}
      <ArrowUpRight className="ml-0.5 inline size-3.5 align-[-0.1em] opacity-60" aria-hidden />
    </a>
  );
}

/**
 * A table as a list: the first column names the row, the others explain it. Stacked on phones,
 * two columns from `sm` up; a third column is a muted line under the second, after its header.
 */
function Table({ block }: { block: Extract<Block, { kind: "table" }> }) {
  const [first, second, ...rest] = block.head;
  return (
    <dl className="my-4 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card text-[14px]">
      <div className="hidden px-4 py-2 text-[12px] text-muted-foreground sm:grid sm:grid-cols-[minmax(0,13rem)_1fr] sm:gap-4">
        <span>{first && <Text content={first} />}</span>
        <span>{second && <Text content={second} />}</span>
      </div>
      {block.rows.map(([name, text, ...more], index) => (
        <div
          key={index}
          className="grid gap-1 px-4 py-3 sm:grid-cols-[minmax(0,13rem)_1fr] sm:gap-4"
        >
          <dt className="min-w-0 font-medium [overflow-wrap:anywhere]">
            {name && <Text content={name} />}
          </dt>
          <dd className="min-w-0">
            {text && <Text content={text} />}
            {more.map((cell, at) => (
              <span key={at} className="mt-0.5 block text-[12.5px] text-muted-foreground">
                {rest[at] && (
                  <>
                    <Text content={rest[at]} />：
                  </>
                )}
                <Text content={cell} />
              </span>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}

type CodeBlock = Extract<Block, { kind: "code" }>;

/** One command copies in one tap; anything longer is a file on the dark surface. */
function Snippet({ block }: { block: CodeBlock }) {
  const shell = ["sh", "bash", "shell", "zsh"].includes(block.language);
  if (shell && !block.text.includes("\n")) return <Command command={block.text} />;
  return <FileExample name={block.title || block.language || "範例"} content={block.text} />;
}

/** Titled code blocks that follow each other are one example in several forms. */
function Code({ run }: { run: CodeBlock[] }) {
  const [current, setCurrent] = useState(0);
  const [only] = run;
  if (run.length === 1 && only) return <Snippet block={only} />;
  const shown = run[current] ?? only;
  return (
    <div className="my-4 grid gap-2">
      <div role="tablist" aria-label="範例" className="flex flex-wrap gap-1">
        {run.map((block, index) => (
          <button
            key={index}
            type="button"
            role="tab"
            aria-selected={index === current}
            onClick={() => setCurrent(index)}
            className={cn(
              "h-8 rounded-full px-3 text-[13px] transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
              index === current
                ? "bg-foreground text-background"
                : "bg-muted text-muted-foreground hover:text-foreground",
            )}
          >
            {block.title || block.language}
          </button>
        ))}
      </div>
      {shown && <Snippet block={shown} />}
    </div>
  );
}

/** Groups each run of titled code blocks, so it can show as tabs. */
function group(blocks: Block[]): (Block | CodeBlock[])[] {
  const out: (Block | CodeBlock[])[] = [];
  for (const block of blocks) {
    const last = out.at(-1);
    if (block.kind === "code" && block.title && Array.isArray(last) && last.at(-1)?.title)
      last.push(block);
    else out.push(block.kind === "code" ? [block] : block);
  }
  return out;
}

export function DocBlocks({ blocks, embeds }: { blocks: Block[]; embeds: EmbedRegistry }) {
  return group(blocks).map((item, index): ReactNode => {
    if (Array.isArray(item)) return <Code key={index} run={item} />;
    switch (item.kind) {
      case "heading":
        return (
          <h3
            key={item.id}
            id={item.id}
            tabIndex={-1}
            className="scroll-mt-24 pt-6 text-[17px] font-semibold tracking-tight outline-none"
          >
            {item.text}
          </h3>
        );
      case "paragraph":
        return (
          <p key={index}>
            <Text content={item.content} />
          </p>
        );
      case "list": {
        const List = item.ordered ? "ol" : "ul";
        return (
          <List
            key={index}
            className={cn(
              "space-y-1.5 pl-5",
              item.ordered ? "list-decimal marker:text-muted-foreground" : "list-disc",
            )}
          >
            {item.items.map((content, at) => (
              <li key={at} className="pl-1">
                <Text content={content} />
              </li>
            ))}
          </List>
        );
      }
      case "table":
        return <Table key={index} block={item} />;
      case "callout": {
        const Icon = item.tone === "warn" ? AlertTriangle : Info;
        return (
          <div
            key={index}
            role="note"
            className={cn(
              "flex gap-3 rounded-2xl px-4 py-3 text-[14px]",
              item.tone === "warn" ? "bg-warning-soft" : "bg-accent",
            )}
          >
            <Icon
              className={cn(
                "mt-0.5 size-4 shrink-0",
                item.tone === "warn" ? "text-warning" : "text-primary",
              )}
              aria-hidden
            />
            <p className="min-w-0">
              <Text content={item.content} />
            </p>
          </div>
        );
      }
      case "embed": {
        const Embed = embeds[item.name];
        return Embed ? (
          <div key={index} className="my-5">
            <Embed />
          </div>
        ) : null;
      }
      case "code":
        return null;
    }
  });
}
