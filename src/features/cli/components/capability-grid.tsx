import { Link } from "@tanstack/react-router";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { capabilityGroups, type Capability } from "@/features/cli/lib/capabilities";

const linkClass =
  "inline-flex items-center gap-0.5 text-[13px] font-medium text-primary underline decoration-primary/30 underline-offset-4 transition-colors hover:decoration-primary";

/** Where a capability leads: its guide page, the Portal, or the agent section below. */
function CapabilityLink({
  link,
  portal,
  onAgent,
}: {
  link: NonNullable<Capability["link"]>;
  portal: string;
  onAgent: () => void;
}) {
  if (link.kind === "page") {
    return (
      <Link to={link.to} className={linkClass}>
        怎麼寫
        <ChevronRight className="size-3.5" aria-hidden />
      </Link>
    );
  }
  if (link.kind === "portal") {
    return (
      <a href={`${portal}/cli`} target="_blank" rel="noopener noreferrer" className={linkClass}>
        Portal 的 hsulab-cli 說明
        <ArrowUpRight className="size-3.5" aria-hidden />
        <span className="sr-only">（新分頁）</span>
      </a>
    );
  }
  return (
    <a
      href="#cli-agent"
      onClick={(event) => {
        event.preventDefault();
        onAgent();
      }}
      className={linkClass}
    >
      看提示詞
    </a>
  );
}

function Item({ item, children }: { item: Capability; children?: ReactNode }) {
  const Icon = item.icon;
  return (
    <li className="flex min-w-0 gap-4">
      <span
        aria-hidden
        className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground"
      >
        <Icon className="size-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <h4 className="text-[15px] font-semibold">{item.name}</h4>
        <p className="mt-1 text-[14px] leading-relaxed text-pretty text-muted-foreground">
          {item.line}
        </p>
        {item.example && (
          <p className="mt-2 font-mono text-[12.5px] leading-5 [overflow-wrap:anywhere] text-foreground/80">
            <span aria-hidden className="mr-[1ch] text-muted-foreground select-none">
              $
            </span>
            {item.example}
          </p>
        )}
        {children && <div className="mt-2">{children}</div>}
      </div>
    </li>
  );
}

/** 可以做什麼: what the CLI covers, one line each, grouped as on the Portal's page. */
export function CapabilityGrid({
  portal,
  reference,
  onAgent,
}: {
  portal: string;
  reference: string;
  onAgent: () => void;
}) {
  return (
    <section aria-labelledby="cli-can" className="pb-20 lg:pb-28">
      <h2
        id="cli-can"
        className="text-[26px] leading-tight font-semibold tracking-tight lg:text-[32px]"
      >
        可以做什麼
      </h2>
      <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-pretty text-muted-foreground">
        網站與 Portal 上大部分的操作都能用指令完成。每個指令的選項與格式見{" "}
        <a
          href={reference}
          target="_blank"
          rel="noopener noreferrer"
          className={`${linkClass} text-[15px] whitespace-nowrap`}
        >
          完整說明
          <ArrowUpRight className="size-3.5" aria-hidden />
          <span className="sr-only">（新分頁）</span>
        </a>
      </p>
      <div className="mt-10 grid gap-x-10 gap-y-12 lg:grid-cols-2">
        {capabilityGroups.map((group, index) => (
          <div key={group.name} className={index === 0 ? "lg:col-span-2" : undefined}>
            <h3 className="mb-5 text-[13px] font-medium tracking-wide text-muted-foreground">
              {group.name}
            </h3>
            <ul
              className={
                index === 0 ? "grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3" : "grid gap-y-8"
              }
            >
              {group.items.map((item) => (
                <Item key={item.name} item={item}>
                  {item.link && (
                    <CapabilityLink link={item.link} portal={portal} onAgent={onAgent} />
                  )}
                </Item>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
