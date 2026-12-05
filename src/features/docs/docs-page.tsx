import { Link } from "@tanstack/react-router";
import { BookOpen, ChevronRight, Search, X } from "lucide-react";
import { useSyncExternalStore } from "react";
import { Page, PageHeader } from "@/features/workspace/components/page-layout";
import { useBarTitle } from "@/features/workspace/components/workspace-shell";
import { useTourLauncher } from "@/features/tour/hooks/tour-launcher";
import { cn } from "@/lib/utils";
import { DOCS_TITLE } from "./config";
import { docs, docsIndex } from "./docs";
import type { DocTopic } from "./model";
import type { DocHit } from "./search";
import type { TourLauncher } from "./tours";
import { TopicView } from "./ui/topic-view";
import type { EmbedRegistry } from "./ui/doc-content";

const embeds: EmbedRegistry = {};

/** The search text outlives the page: going into a result and back keeps it. */
let query = "";
const listeners = new Set<() => void>();
function setQuery(value: string) {
  query = value;
  for (const listener of listeners) listener();
}
function useQuery() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => query,
    () => "",
  );
}

function SearchField({ value, className }: { value: string; className?: string }) {
  return (
    <div className={cn("relative", className)}>
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <input
        type="search"
        value={value}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="搜尋說明"
        aria-label="搜尋說明"
        className="h-10 w-full rounded-xl border border-border bg-card pr-9 pl-9 text-[15px] outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => setQuery("")}
          aria-label="清除搜尋"
          className="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}

const rowClass =
  "group flex min-h-14 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-accent/60 focus-visible:bg-accent/60 focus-visible:outline-none";

function TopicRow({ topic }: { topic: DocTopic }) {
  return (
    <Link to="/workspace/docs/$topic" params={{ topic: topic.id }} className={rowClass}>
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-foreground/80">
        <BookOpen className="size-[18px]" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">{topic.title}</span>
        <span className="mt-0.5 block text-[13px] text-pretty text-muted-foreground">
          {topic.summary}
        </span>
      </span>
      <ChevronRight
        className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
        aria-hidden
      />
    </Link>
  );
}

/** Every category as a captioned group of topic rows. */
function Catalog() {
  return (
    <div className="grid gap-6">
      {docs.categories().map((category) => {
        const topics = docs.topics().filter((topic) => topic.category === category.id);
        if (topics.length === 0) return null;
        return (
          <section
            key={category.id}
            aria-labelledby={`docs-${category.id}`}
            className="grid gap-1.5"
          >
            <h2
              id={`docs-${category.id}`}
              className="px-1 text-[12px] font-medium text-muted-foreground"
            >
              {category.title}
            </h2>
            <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
              {topics.map((topic) => (
                <TopicRow key={topic.id} topic={topic} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Hits({ hits, compact }: { hits: DocHit[]; compact?: boolean }) {
  if (hits.length === 0)
    return <p className="px-1 py-6 text-center text-sm text-muted-foreground">沒有符合的說明</p>;
  return (
    <div className="grid gap-1.5">
      <p className="px-1 text-[12px] text-muted-foreground" aria-live="polite">
        {hits.length} 個結果
      </p>
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {hits.map((hit) => (
          <li key={`${hit.topic}#${hit.section ?? ""}`}>
            <Link
              to="/workspace/docs/$topic"
              params={{ topic: hit.topic }}
              hash={hit.section}
              className={cn(rowClass, compact && "min-h-0 px-3 py-2")}
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-medium">
                  {hit.section ? `${hit.context} › ${hit.title}` : hit.title}
                </span>
                <span className="mt-0.5 line-clamp-2 block text-[12.5px] text-muted-foreground">
                  {hit.snippet}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The desktop side list: search, then every topic by category. */
function SideNav({ active, value }: { active?: string; value: string }) {
  const hits = value.trim() ? docsIndex.search(value, 20) : null;
  return (
    <nav
      aria-label={DOCS_TITLE}
      className="sticky top-6 hidden max-h-[calc(100dvh-3rem)] gap-4 overflow-y-auto pr-1 pb-6 lg:grid lg:content-start"
    >
      <SearchField value={value} />
      {hits ? (
        <Hits hits={hits} compact />
      ) : (
        docs.categories().map((category) => (
          <div key={category.id} className="grid gap-0.5">
            <p className="px-2.5 pb-1 text-[11px] font-medium tracking-wider text-muted-foreground">
              {category.title}
            </p>
            {docs
              .topics()
              .filter((topic) => topic.category === category.id)
              .map((topic) => (
                <Link
                  key={topic.id}
                  to="/workspace/docs/$topic"
                  params={{ topic: topic.id }}
                  aria-current={topic.id === active ? "page" : undefined}
                  className={cn(
                    "rounded-lg px-2.5 py-1.5 text-[14px] transition-colors hover:bg-accent/60",
                    topic.id === active
                      ? "bg-accent font-medium text-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  {topic.title}
                </Link>
              ))}
          </div>
        ))
      )}
    </nav>
  );
}

/**
 * 說明 in the workspace. Desktop: the topic list stays on the left while topics change on the
 * right. Phones: the list is its own page and a topic drills in from it (the shell's back bar).
 */
export function DocsPage({ topicId, section }: { topicId?: string; section?: string }) {
  const value = useQuery();
  const launcher = useTourLauncher();
  const tours: TourLauncher = { available: launcher.available, start: launcher.start };
  const topic = topicId ? docs.topic(topicId) : undefined;
  useBarTitle(topic?.title ?? null);
  const hits = value.trim() ? docsIndex.search(value) : null;

  return (
    <Page width="wide">
      <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10 xl:grid-cols-[17rem_minmax(0,1fr)] xl:gap-14">
        <SideNav active={topic?.id} value={value} />
        <div className="min-w-0">
          {topic ? (
            <>
              <PageHeader title={topic.title} description={topic.summary} />
              <TopicView
                topic={topic}
                section={section}
                source={docs}
                embeds={embeds}
                tours={tours}
              />
            </>
          ) : (
            <>
              <PageHeader
                title={DOCS_TITLE}
                description="每個功能做什麼、怎麼用。先看快速理解，需要時再看技術細節。"
              />
              <SearchField value={value} className="mb-5 lg:hidden" />
              {hits ? (
                <>
                  <div className="lg:hidden">
                    <Hits hits={hits} />
                  </div>
                  <div className="hidden lg:block">
                    <Catalog />
                  </div>
                </>
              ) : (
                <Catalog />
              )}
            </>
          )}
        </div>
      </div>
    </Page>
  );
}
